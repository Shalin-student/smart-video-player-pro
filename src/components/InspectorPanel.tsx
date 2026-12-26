import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark as BookmarkIcon,
  FileDown,
  FlipHorizontal2,
  Layers,
  Pause,
  PenTool,
  Play,
  RotateCcw,
  RotateCw,
  Sliders,
  Timer,
  Trash2,
  Volume2,
  X,
  Zap,
} from 'lucide-react';
import {
  Bookmark,
  BookmarkTag,
  PdfQueueItem,
  PlayerSettings,
  Playlist,
  VideoFilters,
  VideoItem,
} from '../types/player';
import { EQ_FREQUENCIES, EQ_PRESETS } from '../lib/audioEngine';
import { DEFAULT_AUDIO_EQ, DEFAULT_VIDEO_FILTERS } from '../lib/storage';
import { formatTime } from '../utils/format';

// Strictly 3 clean Studio Tools tabs: Notes (Bookmarks + PDF Queue), FX/EQ, Focus (Study/Sleep Timer only)
export type InspectorTab = 'bookmarks' | 'fx' | 'timer';

export interface StudyTimerState {
  durationMin: number;
  remainingSec: number;
  running: boolean;
  pauseOnEnd: boolean;
}

interface InspectorPanelProps {
  activeTab: InspectorTab;
  onChangeTab: (tab: InspectorTab) => void;
  playlist: Playlist;
  video: VideoItem | null;
  bookmarks: Bookmark[];
  pdfQueue: PdfQueueItem[];
  currentTime: number;
  isPlaying: boolean;
  settings: PlayerSettings;
  studyTimer: StudyTimerState;
  onToggleTimerRun: () => void;
  onResetTimer: () => void;
  onSelectTimerMinutes: (minutes: number) => void;
  onToggleTimerPauseOnEnd: (pauseOnEnd: boolean) => void;
  onSeekTo: (seconds: number) => void;
  onGetAudioBars: () => number[];
  onUpdateBookmark: (id: string, patch: { title: string; note: string; tag: BookmarkTag }) => void;
  onDeleteBookmark: (id: string) => void;
  onDeletePdfQueueItem: (id: string) => void;
  onExportCombinedPdf: () => void;
  onUpdateSettings: (updater: (prev: PlayerSettings) => PlayerSettings) => void;
  onToggleSmartAdaptive?: (enabled: boolean) => void;
  onNotify: (text: string, tone?: 'default' | 'success' | 'info') => void;
  onClose?: () => void;
}

const FILTER_PRESETS: Record<string, { label: string; filters: Partial<VideoFilters> }> = {
  standard: { label: 'Standard', filters: { brightness: 100, contrast: 100, saturate: 100, sepia: 0, invert: 0 } },
  cinema: { label: 'Cinema', filters: { brightness: 98, contrast: 118, saturate: 122, sepia: 4, invert: 0 } },
  night: { label: 'Night Study', filters: { brightness: 86, contrast: 105, saturate: 88, sepia: 28, invert: 0 } },
  whiteboard: { label: 'Whiteboard+', filters: { brightness: 112, contrast: 135, saturate: 95, sepia: 0, invert: 0 } },
  darkInvert: { label: 'Dark Slides', filters: { brightness: 92, contrast: 112, saturate: 90, sepia: 8, invert: 100 } },
};

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  activeTab,
  onChangeTab,
  video,
  bookmarks,
  pdfQueue,
  isPlaying,
  settings,
  studyTimer,
  onToggleTimerRun,
  onResetTimer,
  onSelectTimerMinutes,
  onToggleTimerPauseOnEnd,
  onSeekTo,
  onGetAudioBars,
  onUpdateBookmark,
  onDeleteBookmark,
  onDeletePdfQueueItem,
  onExportCombinedPdf,
  onUpdateSettings,
  onToggleSmartAdaptive,
  onNotify,
  onClose,
}) => {
  const [editingBmId, setEditingBmId] = useState<string | null>(null);
  const [editBmNote, setEditBmNote] = useState('');
  const [customTimerInput, setCustomTimerInput] = useState('');

  // Audio Spectrum visualizer bars (when FX tab is open)
  const [bars, setBars] = useState<number[]>(() => Array(16).fill(0.08));
  const getAudioBarsRef = useRef(onGetAudioBars);
  getAudioBarsRef.current = onGetAudioBars;

  useEffect(() => {
    if (activeTab !== 'fx') return;
    if (!isPlaying) {
      setBars(Array(16).fill(0.05));
      return;
    }
    const id = window.setInterval(() => {
      setBars(getAudioBarsRef.current());
    }, 85);
    return () => window.clearInterval(id);
  }, [activeTab, isPlaying]);

  const videoBookmarks = useMemo(() => {
    return bookmarks
      .filter((b) => b.videoId === video?.id)
      .sort((a, b) => a.timestamp - b.timestamp);
  }, [bookmarks, video?.id]);

  const videoPdfQueue = useMemo(() => {
    return pdfQueue
      .filter((q) => q.videoId === video?.id)
      .sort((a, b) => a.timestamp - b.timestamp);
  }, [pdfQueue, video?.id]);

  const totalNoteItems = videoBookmarks.length + videoPdfQueue.length;

  // Circular SVG progress ring for Study Focus / Sleep Timer
  const totalTimerSec = Math.max(1, studyTimer.durationMin * 60);
  const timerPct = Math.max(0, Math.min(1, studyTimer.remainingSec / totalTimerSec));
  const ringRadius = 66;
  const ringCirc = 2 * Math.PI * ringRadius;
  const ringOffset = ringCirc * (1 - timerPct);

  return (
    <aside className="side-panel left sp-studio-drawer">
      {onClose && (
        <div className="sp-drawer-header">
          <span style={{ fontWeight: 900, fontSize: 13, letterSpacing: '0.05em', textTransform: 'uppercase' }}>
            STUDIO TOOLS
          </span>
          <button className="sp-sidebar-icon-btn" onClick={onClose} title="Close Studio Tools (Esc)" aria-label="Close Studio Tools">
            <X size={15} />
          </button>
        </div>
      )}

      {/* Clean 3-Tab Switcher: Notes | FX/EQ | Focus */}
      <div className="tab-bar">
        <button className={`tab-btn ${activeTab === 'bookmarks' ? 'active' : ''}`} onClick={() => onChangeTab('bookmarks')}>
          <BookmarkIcon size={14} />
          <span>Notes{totalNoteItems > 0 ? ` (${totalNoteItems})` : ''}</span>
        </button>
        <button className={`tab-btn ${activeTab === 'fx' ? 'active' : ''}`} onClick={() => onChangeTab('fx')}>
          <Sliders size={14} />
          <span>FX/EQ</span>
        </button>
        <button className={`tab-btn ${activeTab === 'timer' ? 'active' : ''}`} onClick={() => onChangeTab('timer')}>
          <Timer size={14} />
          <span>Focus</span>
        </button>
      </div>

      <div className="panel-scroll">
        {/* TAB 1: CLEAN NOTES — ONLY Bookmark/Capture Image, Timing, Note & Export PDF Button */}
        {activeTab === 'bookmarks' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <button
              type="button"
              className="btn-primary"
              style={{ width: '100%', height: 38, fontSize: 12.5, fontWeight: 800 }}
              disabled={totalNoteItems === 0}
              onClick={onExportCombinedPdf}
              title="Export all bookmarks and queued pause edits for this video as 1 combined PDF"
            >
              <FileDown size={15} />
              EXPORT PDF{totalNoteItems > 0 ? ` (${totalNoteItems} ${totalNoteItems === 1 ? 'Item' : 'Items'})` : ''}
            </button>

            {totalNoteItems === 0 ? (
              <div
                style={{
                  textAlign: 'center',
                  padding: '28px 14px',
                  color: 'var(--text-muted)',
                  fontSize: 12.5,
                  lineHeight: 1.55,
                  borderRadius: 12,
                  background: 'var(--bg-subtle)',
                  border: '1px dashed var(--border-strong)',
                }}
              >
                <BookmarkIcon size={24} style={{ opacity: 0.45, marginBottom: 8 }} />
                <div style={{ fontWeight: 700, color: 'var(--text-bright)', marginBottom: 4 }}>
                  No saved notes or captures yet
                </div>
                <div>
                  Press <span className="kbd">B</span> in fullscreen to pause &amp; write a note, or draw on pause and save to your PDF queue.
                </div>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {/* Saved Visual Bookmarks (Image + Timing + Note ONLY) */}
                {videoBookmarks.map((bm) => (
                  <div
                    key={bm.id}
                    className="sp-clean-note-card"
                    style={{
                      padding: 10,
                      borderRadius: 11,
                      background: 'var(--bg-subtle)',
                      border: '1px solid var(--border-subtle)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 8,
                    }}
                  >
                    {bm.thumbnail && (
                      <img
                        src={bm.thumbnail}
                        alt={`Bookmark at ${formatTime(bm.timestamp)}`}
                        onClick={() => onSeekTo(bm.timestamp)}
                        style={{
                          width: '100%',
                          aspectRatio: '16 / 9',
                          objectFit: 'cover',
                          borderRadius: 8,
                          cursor: 'pointer',
                          border: '1px solid var(--border-subtle)',
                        }}
                      />
                    )}
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                      <button
                        type="button"
                        onClick={() => onSeekTo(bm.timestamp)}
                        style={{
                          background: 'var(--accent-soft)',
                          color: 'var(--accent-ink)',
                          border: 'none',
                          borderRadius: 6,
                          padding: '3px 8px',
                          fontSize: 11.5,
                          fontWeight: 800,
                          fontFamily: 'monospace',
                          cursor: 'pointer',
                        }}
                        title="Jump to this timestamp"
                      >
                        {formatTime(bm.timestamp)}
                      </button>
                      <div style={{ display: 'flex', gap: 4 }}>
                        <button
                          type="button"
                          onClick={() => {
                            if (editingBmId === bm.id) {
                              setEditingBmId(null);
                            } else {
                              setEditingBmId(bm.id);
                              setEditBmNote(bm.note || bm.title);
                            }
                          }}
                          title="Edit note"
                          style={{ background: 'none', border: 'none', color: 'var(--accent)', padding: 4, cursor: 'pointer' }}
                        >
                          <PenTool size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteBookmark(bm.id)}
                          title="Delete bookmark"
                          style={{ background: 'none', border: 'none', color: 'var(--text-faint)', padding: 4, cursor: 'pointer' }}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>

                    {editingBmId === bm.id ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                        <textarea
                          className="input-field"
                          rows={3}
                          style={{ fontSize: 12.5 }}
                          value={editBmNote}
                          onChange={(e) => setEditBmNote(e.target.value)}
                          placeholder="Write your study note..."
                          autoFocus
                        />
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button
                            type="button"
                            className="btn-primary"
                            style={{ height: 28, fontSize: 11.5, padding: '0 10px' }}
                            onClick={() => {
                              const cleaned = editBmNote.trim();
                              onUpdateBookmark(bm.id, {
                                title: cleaned ? cleaned.slice(0, 60) : `Note @ ${formatTime(bm.timestamp)}`,
                                note: cleaned,
                                tag: bm.tag,
                              });
                              setEditingBmId(null);
                              onNotify('Note updated', 'success');
                            }}
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            className="btn-secondary"
                            style={{ height: 28, fontSize: 11.5, padding: '0 8px' }}
                            onClick={() => setEditingBmId(null)}
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div
                        onClick={() => onSeekTo(bm.timestamp)}
                        style={{
                          fontSize: 12.5,
                          color: 'var(--text-bright)',
                          lineHeight: 1.5,
                          whiteSpace: 'pre-wrap',
                          cursor: 'pointer',
                        }}
                      >
                        {bm.note || bm.title}
                      </div>
                    )}
                  </div>
                ))}

                {/* Queued Annotated Pause Screenshots (Part of the SAME Single Combined PDF!) */}
                {videoPdfQueue.map((item) => (
                  <div
                    key={item.id}
                    className="sp-clean-note-card"
                    style={{
                      padding: 10,
                      borderRadius: 11,
                      background: 'var(--bg-subtle)',
                      border: '1px solid var(--accent)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 8,
                    }}
                  >
                    {item.jpegDataUrl && (
                      <img
                        src={item.jpegDataUrl}
                        alt={item.label}
                        onClick={() => onSeekTo(item.timestamp)}
                        style={{
                          width: '100%',
                          aspectRatio: '16 / 9',
                          objectFit: 'cover',
                          borderRadius: 8,
                          cursor: 'pointer',
                          border: '1px solid var(--border-subtle)',
                        }}
                      />
                    )}
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <button
                          type="button"
                          onClick={() => onSeekTo(item.timestamp)}
                          style={{
                            background: 'var(--accent-soft)',
                            color: 'var(--accent-ink)',
                            border: 'none',
                            borderRadius: 6,
                            padding: '3px 8px',
                            fontSize: 11.5,
                            fontWeight: 800,
                            fontFamily: 'monospace',
                            cursor: 'pointer',
                          }}
                        >
                          {item.timestampLabel}
                        </button>
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                            fontSize: 10.5,
                            fontWeight: 700,
                            color: 'var(--text-muted)',
                          }}
                        >
                          <Layers size={11} /> Annotated
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => onDeletePdfQueueItem(item.id)}
                        title="Remove from PDF queue"
                        style={{ background: 'none', border: 'none', color: 'var(--text-faint)', padding: 4, cursor: 'pointer' }}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                    {item.note && (
                      <div style={{ fontSize: 12.5, color: 'var(--text-bright)', lineHeight: 1.5, whiteSpace: 'pre-wrap' }}>
                        {item.note}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: VIDEO FX & 5-BAND WEB AUDIO EQ */}
        {activeTab === 'fx' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div
              style={{
                padding: 12,
                borderRadius: 11,
                background: 'var(--bg-subtle)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text-bright)', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Volume2 size={14} color="var(--teal)" /> Web Audio Engine &amp; 5-Band EQ
                </span>
                <button
                  onClick={() => onUpdateSettings((prev) => ({ ...prev, audioEq: DEFAULT_AUDIO_EQ }))}
                  style={{ background: 'none', border: 'none', color: 'var(--accent)', fontSize: 11 }}
                >
                  Reset Audio
                </button>
              </div>

              <div
                style={{
                  height: 44,
                  display: 'flex',
                  alignItems: 'flex-end',
                  gap: 3,
                  padding: '4px 6px',
                  borderRadius: 8,
                  background: 'var(--bg-canvas)',
                  marginBottom: 10,
                }}
              >
                {bars.map((val, i) => (
                  <div
                    key={i}
                    style={{
                      flex: 1,
                      height: `${Math.max(8, Math.round(val * 100))}%`,
                      borderRadius: 3,
                      background: `linear-gradient(to top, var(--accent-strong), var(--teal))`,
                      transition: 'height 0.08s linear',
                    }}
                  />
                ))}
              </div>

              {/* 300% Volume Boost */}
              <div style={{ marginBottom: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 3 }}>
                  <span>Volume Boost</span>
                  <span style={{ fontWeight: 700, color: settings.audioEq.volumeBoost > 100 ? 'var(--warning)' : 'var(--accent-ink)' }}>
                    {settings.audioEq.volumeBoost}%
                  </span>
                </div>
                <input
                  type="range"
                  min={50}
                  max={300}
                  step={5}
                  value={settings.audioEq.volumeBoost}
                  onChange={(e) =>
                    onUpdateSettings((prev) => ({
                      ...prev,
                      audioEq: { ...prev.audioEq, enabled: true, volumeBoost: Number(e.target.value) },
                    }))
                  }
                  style={{ width: '100%', accentColor: 'var(--warning)' }}
                />
              </div>

              {/* EQ Presets */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 4, marginBottom: 10 }}>
                {Object.entries(EQ_PRESETS).map(([key, preset]) => (
                  <button
                    key={key}
                    onClick={() =>
                      onUpdateSettings((prev) => ({
                        ...prev,
                        audioEq: {
                          ...prev.audioEq,
                          enabled: true,
                          preset: key,
                          bands: [...preset.bands] as [number, number, number, number, number],
                        },
                      }))
                    }
                    style={{
                      padding: '5px 4px',
                      borderRadius: 7,
                      border: '1px solid',
                      borderColor: settings.audioEq.preset === key ? 'var(--border-strong)' : 'var(--border-subtle)',
                      background: settings.audioEq.preset === key ? 'var(--teal-soft)' : 'var(--bg-canvas)',
                      color: settings.audioEq.preset === key ? 'var(--text-bright)' : 'var(--text-primary)',
                      fontSize: 11,
                      fontWeight: 600,
                    }}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              {/* 5-Band EQ Sliders */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 6, marginBottom: 10 }}>
                {EQ_FREQUENCIES.map((freq, idx) => (
                  <div key={freq} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
                    <span style={{ fontSize: 10, fontFamily: 'monospace', color: 'var(--accent-ink)' }}>
                      {settings.audioEq.bands[idx] > 0 ? `+${settings.audioEq.bands[idx]}` : settings.audioEq.bands[idx]}dB
                    </span>
                    <input
                      type="range"
                      min={-12}
                      max={12}
                      step={1}
                      value={settings.audioEq.bands[idx]}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        onUpdateSettings((prev) => {
                          const nextBands = [...prev.audioEq.bands] as [number, number, number, number, number];
                          nextBands[idx] = val;
                          return {
                            ...prev,
                            audioEq: { ...prev.audioEq, enabled: true, preset: 'custom', bands: nextBands },
                          };
                        });
                      }}
                      style={{ writingMode: 'vertical-lr', direction: 'rtl', height: 74, width: 18, accentColor: 'var(--teal)' }}
                      aria-label={`${freq} Hz EQ band`}
                    />
                    <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                      {freq >= 1000 ? `${(freq / 1000).toFixed(1)}k` : `${freq}`}
                    </span>
                  </div>
                ))}
              </div>

              {/* Smart Adaptive Pace & Mono */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 7, paddingTop: 8, borderTop: '1px solid var(--border-subtle)' }}>
                <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 12, cursor: 'pointer' }}>
                  <span style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700 }}>
                      <Zap size={13} color="var(--teal)" /> Smart Adaptive
                    </span>
                    <span style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
                      Adjust to speech pace (1.0× dense ↔ 2.0× casual)
                    </span>
                  </span>
                  <input
                    type="checkbox"
                    checked={settings.audioEq.silenceSkip}
                    onChange={(e) => {
                      if (onToggleSmartAdaptive) {
                        onToggleSmartAdaptive(e.target.checked);
                      } else {
                        onUpdateSettings((prev) => ({
                          ...prev,
                          audioEq: { ...prev.audioEq, enabled: true, silenceSkip: e.target.checked },
                        }));
                      }
                    }}
                  />
                </label>

                <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 12, cursor: 'pointer' }}>
                  <span>Mono Mix (fix 1-ear lectures)</span>
                  <input
                    type="checkbox"
                    checked={settings.audioEq.mono}
                    onChange={(e) =>
                      onUpdateSettings((prev) => ({
                        ...prev,
                        audioEq: { ...prev.audioEq, enabled: true, mono: e.target.checked },
                      }))
                    }
                  />
                </label>
              </div>
            </div>

            {/* Video Filters & Transform */}
            <div
              style={{
                padding: 12,
                borderRadius: 11,
                background: 'var(--bg-subtle)',
                border: '1px solid var(--border-subtle)',
                display: 'flex',
                flexDirection: 'column',
                gap: 9,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text-bright)' }}>Video Filters &amp; Transform</span>
                <button
                  onClick={() => onUpdateSettings((prev) => ({ ...prev, filters: DEFAULT_VIDEO_FILTERS }))}
                  style={{ background: 'none', border: 'none', color: 'var(--accent)', fontSize: 11, display: 'inline-flex', alignItems: 'center', gap: 4 }}
                >
                  <RotateCcw size={11} /> Reset
                </button>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                {Object.entries(FILTER_PRESETS).map(([key, p]) => (
                  <button
                    key={key}
                    onClick={() =>
                      onUpdateSettings((prev) => ({
                        ...prev,
                        filters: { ...prev.filters, ...p.filters },
                      }))
                    }
                    style={{
                      padding: '4px 8px',
                      borderRadius: 7,
                      border: '1px solid var(--border-strong)',
                      background: 'var(--bg-canvas)',
                      fontSize: 11,
                      fontWeight: 600,
                    }}
                  >
                    {p.label}
                  </button>
                ))}
              </div>

              {(
                [
                  ['brightness', 'Brightness', 50, 180, '%'],
                  ['contrast', 'Contrast', 50, 180, '%'],
                  ['saturate', 'Saturation', 0, 200, '%'],
                  ['sepia', 'Warmth (Sepia)', 0, 100, '%'],
                  ['zoom', 'Zoom', 100, 200, '%'],
                ] as const
              ).map(([key, label, min, max, unit]) => (
                <div key={key} style={{ fontSize: 12 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 2 }}>
                    <span style={{ color: 'var(--text-muted)' }}>{label}</span>
                    <span style={{ fontFamily: 'monospace' }}>
                      {settings.filters[key]}
                      {unit}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={min}
                    max={max}
                    value={settings.filters[key]}
                    onChange={(e) =>
                      onUpdateSettings((prev) => ({
                        ...prev,
                        filters: { ...prev.filters, [key]: Number(e.target.value) },
                      }))
                    }
                    style={{ width: '100%', accentColor: 'var(--accent)' }}
                  />
                </div>
              ))}

              <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
                <button
                  className="btn-secondary"
                  style={{ flex: 1, height: 30, fontSize: 12 }}
                  onClick={() =>
                    onUpdateSettings((prev) => ({
                      ...prev,
                      filters: { ...prev.filters, rotate: ((prev.filters.rotate + 90) % 360) as 0 | 90 | 180 | 270 },
                    }))
                  }
                >
                  <RotateCw size={13} /> Rotate ({settings.filters.rotate}°)
                </button>
                <button
                  className="btn-secondary"
                  style={{ flex: 1, height: 30, fontSize: 12 }}
                  onClick={() =>
                    onUpdateSettings((prev) => ({
                      ...prev,
                      filters: { ...prev.filters, flipH: !prev.filters.flipH },
                    }))
                  }
                >
                  <FlipHorizontal2 size={13} /> {settings.filters.flipH ? 'Mirrored' : 'Mirror'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: FOCUS — STRICTLY Study Focus / Sleep Timer ONLY */}
        {activeTab === 'timer' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div
              style={{
                padding: 18,
                borderRadius: 14,
                background: 'var(--bg-subtle)',
                border: '1px solid var(--border-subtle)',
                textAlign: 'center',
              }}
            >
              <div
                style={{
                  fontSize: 11.5,
                  fontWeight: 800,
                  textTransform: 'uppercase',
                  letterSpacing: '0.07em',
                  color: 'var(--text-muted)',
                  marginBottom: 12,
                }}
              >
                Study Focus / Sleep Timer
              </div>

              {/* Sleek Circular Countdown Ring */}
              <div style={{ position: 'relative', width: 156, height: 156, margin: '0 auto 14px' }}>
                <svg width="156" height="156" viewBox="0 0 156 156" style={{ transform: 'rotate(-90deg)' }}>
                  <circle
                    cx="78"
                    cy="78"
                    r={ringRadius}
                    fill="none"
                    stroke="var(--border-subtle)"
                    strokeWidth="8"
                  />
                  <circle
                    cx="78"
                    cy="78"
                    r={ringRadius}
                    fill="none"
                    stroke={studyTimer.running ? 'var(--accent)' : 'var(--teal)'}
                    strokeWidth="8"
                    strokeLinecap="round"
                    strokeDasharray={ringCirc}
                    strokeDashoffset={ringOffset}
                    style={{ transition: 'stroke-dashoffset 0.45s ease' }}
                  />
                </svg>
                <div
                  data-testid="study-timer-readout"
                  style={{
                    position: 'absolute',
                    inset: 0,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <span style={{ fontSize: 30, fontWeight: 800, fontFamily: 'monospace', color: 'var(--text-bright)' }}>
                    {formatTime(studyTimer.remainingSec)}
                  </span>
                  <span style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--text-muted)', marginTop: 2 }}>
                    {studyTimer.running ? 'ACTIVE' : 'PAUSED'}
                  </span>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'center', gap: 6, marginBottom: 10, flexWrap: 'wrap' }}>
                {[5, 15, 25, 45, 60].map((m) => (
                  <button
                    key={m}
                    onClick={() => onSelectTimerMinutes(m)}
                    style={{
                      padding: '5px 10px',
                      borderRadius: 8,
                      border: '1px solid',
                      borderColor: studyTimer.durationMin === m ? 'var(--accent)' : 'var(--border-strong)',
                      background: studyTimer.durationMin === m ? 'var(--accent-soft)' : 'var(--bg-canvas)',
                      color: studyTimer.durationMin === m ? 'var(--accent-ink)' : 'var(--text-primary)',
                      fontSize: 11.5,
                      fontWeight: 700,
                    }}
                  >
                    {m}m
                  </button>
                ))}
              </div>

              {/* Unlimited Custom Minutes Input (No 60-min ceiling — e.g. 90, 120, 180, up to 1440 min!) */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const mins = Math.round(Number(customTimerInput));
                  if (!Number.isFinite(mins) || mins < 1) {
                    onNotify('Enter a custom duration in minutes (e.g. 75, 90, 120)', 'info');
                    return;
                  }
                  const clamped = Math.min(1440, mins);
                  onSelectTimerMinutes(clamped);
                  setCustomTimerInput('');
                  onNotify(`Focus timer set to ${clamped} min`, 'success');
                }}
                style={{ display: 'flex', gap: 6, justifyContent: 'center', marginBottom: 14 }}
              >
                <input
                  type="number"
                  min={1}
                  max={1440}
                  step={1}
                  value={customTimerInput}
                  onChange={(e) => setCustomTimerInput(e.target.value)}
                  onKeyDown={(e) => e.stopPropagation()}
                  onKeyUp={(e) => e.stopPropagation()}
                  placeholder="Custom min (e.g. 90, 120…)"
                  aria-label="Custom focus timer minutes"
                  data-testid="custom-timer-input"
                  style={{
                    flex: 1,
                    minWidth: 0,
                    height: 32,
                    padding: '0 10px',
                    borderRadius: 8,
                    border: '1.5px solid var(--border-strong)',
                    background: 'var(--bg-canvas)',
                    color: 'var(--text-bright)',
                    fontSize: 12,
                    fontWeight: 600,
                  }}
                />
                <button
                  type="submit"
                  className="btn-secondary"
                  data-testid="custom-timer-set-btn"
                  style={{ height: 32, padding: '0 12px', fontSize: 11.5, fontWeight: 800, flexShrink: 0 }}
                >
                  Set
                </button>
              </form>

              <div style={{ display: 'flex', gap: 8, justifyContent: 'center', marginBottom: 12 }}>
                <button className="btn-primary" style={{ height: 36, flex: 1 }} onClick={onToggleTimerRun}>
                  {studyTimer.running ? <Pause size={14} /> : <Play size={14} />}
                  {studyTimer.running ? 'Pause Timer' : 'Start Timer'}
                </button>
                <button className="btn-secondary" style={{ height: 36 }} onClick={onResetTimer}>
                  Reset
                </button>
              </div>

              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--text-muted)', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={studyTimer.pauseOnEnd}
                  onChange={(e) => onToggleTimerPauseOnEnd(e.target.checked)}
                />
                Pause screen &amp; show Break Reminder at 0:00
              </label>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
