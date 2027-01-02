import React, { useEffect, useMemo, useState } from 'react';
import {
  Bookmark as BookmarkIcon,
  Check,
  FileDown,
  FlipHorizontal2,
  Layers,
  PanelRightClose,
  Pencil,
  RotateCcw,
  RotateCw,
  Sliders,
  Timer,
  Trash2,
} from 'lucide-react';
import { SwitchRow } from '../components/SwitchRow';
import { StudyTimer, useTimer } from '../app/StudyTimer';
import { EQ_FREQUENCIES, EQ_PRESETS } from '../lib/audioEngine';
import { DEFAULT_AUDIO_EQ, DEFAULT_VIDEO_FILTERS } from '../lib/storage';
import '../styles/study-tools.css';
import { AudioEqSettings, Bookmark, BookmarkTag, PdfQueueItem, PlayerSettings, VideoFilters } from '../types/player';
import { formatTime } from '../utils/format';
import { PauseIcon, PlayIcon } from './icons';

export type StudyTab = 'notes' | 'fx' | 'timer';
type UpdateSettings = (change: (settings: PlayerSettings) => PlayerSettings) => void;

interface StudySidebarProps {
  tab: StudyTab;
  bookmarks: Bookmark[];
  pages: PdfQueueItem[];
  playing: boolean;
  settings: PlayerSettings;
  timer: StudyTimer;
  onTab: (tab: StudyTab) => void;
  onSeek: (time: number) => void;
  getBars: () => number[];
  onUpdateBookmark: (id: string, patch: { title: string; note: string; tag: BookmarkTag }) => void;
  onDeleteBookmark: (id: string) => void;
  onMakeCard: (bookmark: Bookmark) => void;
  onDeletePage: (id: string) => void;
  onExportPdf: () => void;
  onUpdateSettings: UpdateSettings;
  onAdaptive: (on: boolean) => void;
  onClose: () => void;
}

const TABS: [StudyTab, string, React.ReactNode][] = [
  ['notes', 'Notes', <BookmarkIcon key="n" size={15} />],
  ['fx', 'Picture & sound', <Sliders key="f" size={15} />],
  ['timer', 'Timer', <Timer key="t" size={15} />],
];

export const StudySidebar: React.FC<StudySidebarProps> = (p) => (
  <aside className="study-side" aria-label="Study tools" data-own-scroll>
    <div className="study-side-head">
      <div className="segment" role="tablist">
        {TABS.map(([id, label, icon]) => (
          <button key={id} type="button" role="tab" aria-selected={p.tab === id} onClick={() => p.onTab(id)}>
            {icon} <span>{label}</span>
          </button>
        ))}
      </div>
      <button type="button" className="btn is-icon is-small" onClick={p.onClose} aria-label="Close study tools">
        <PanelRightClose size={18} />
      </button>
    </div>
    <div className="study-side-body">
      {p.tab === 'notes' && <NotesTab {...p} />}
      {p.tab === 'fx' && <FxTab {...p} />}
      {p.tab === 'timer' && <TimerTab timer={p.timer} />}
    </div>
  </aside>
);

/* ---------- Notes ---------- */

const NotesTab: React.FC<StudySidebarProps> = (p) => {
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const notes = useMemo(() => [...p.bookmarks].sort((a, b) => a.timestamp - b.timestamp), [p.bookmarks]);
  const total = notes.length + p.pages.length;
  if (total === 0) {
    return (
      <p className="study-empty">
        <strong>No notes yet</strong>
        <span>
          Press <span className="kbd">B</span> while a lecture plays to write one, or draw on the paused video and save the page.
        </span>
      </p>
    );
  }
  const save = (note: Bookmark) => {
    const text = editing?.text.trim() ?? '';
    p.onUpdateBookmark(note.id, { title: text ? text.slice(0, 60) : `Note at ${formatTime(note.timestamp)}`, note: text, tag: note.tag });
    setEditing(null);
  };
  return (
    <>
      <button type="button" className="btn is-yellow" onClick={p.onExportPdf}>
        <FileDown size={16} /> Save as PDF ({total})
      </button>
      {notes.map((note) => (
        <article key={note.id} className="study-note">
          {note.thumbnail && <img src={note.thumbnail} alt="" loading="lazy" onClick={() => p.onSeek(note.timestamp)} />}
          <div className="study-note-bar">
            <button type="button" className="chip is-yellow num" title="Go to this moment" onClick={() => p.onSeek(note.timestamp)}>
              {formatTime(note.timestamp)}
            </button>
            <span className="study-space" />
            <button
              type="button"
              className="btn is-icon is-small is-flat"
              title="Make a flashcard"
              aria-label="Make a flashcard"
              onClick={() => p.onMakeCard(note)}
            >
              <Layers size={16} />
            </button>
            <button
              type="button"
              className="btn is-icon is-small is-flat"
              aria-label="Change note"
              onClick={() => setEditing(editing?.id === note.id ? null : { id: note.id, text: note.note || note.title })}
            >
              <Pencil size={15} />
            </button>
            <button type="button" className="btn is-icon is-small is-flat" aria-label="Delete note" onClick={() => p.onDeleteBookmark(note.id)}>
              <Trash2 size={15} />
            </button>
          </div>
          {editing?.id === note.id ? (
            <>
              <textarea
                className="field"
                rows={3}
                autoFocus
                value={editing.text}
                onChange={(event) => setEditing({ id: note.id, text: event.target.value })}
                onKeyDown={(event) => {
                  event.stopPropagation();
                  if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) save(note);
                  if (event.key === 'Escape') {
                    event.preventDefault();
                    setEditing(null);
                  }
                }}
              />
              <button type="button" className="btn is-small is-blue" onClick={() => save(note)}>
                <Check size={15} /> Save
              </button>
            </>
          ) : (
            <p>{note.note || note.title}</p>
          )}
        </article>
      ))}
      {p.pages.map((page) => (
        <article key={page.id} className="study-note">
          <img src={page.jpegDataUrl} alt={page.label} loading="lazy" onClick={() => p.onSeek(page.timestamp)} />
          <div className="study-note-bar">
            <button type="button" className="chip is-mint num" title="Go to this moment" onClick={() => p.onSeek(page.timestamp)}>
              {page.timestampLabel}
            </button>
            <span>Drawing</span>
            <span className="study-space" />
            <button type="button" className="btn is-icon is-small is-flat" aria-label="Delete drawing" onClick={() => p.onDeletePage(page.id)}>
              <Trash2 size={15} />
            </button>
          </div>
          {page.note && <p>{page.note}</p>}
        </article>
      ))}
    </>
  );
};

/* ---------- Picture and sound ---------- */

const PICTURES: [string, Partial<VideoFilters>][] = [
  ['Normal', { brightness: 100, contrast: 100, saturate: 100, sepia: 0, invert: 0 }],
  ['Clear board', { brightness: 112, contrast: 135, saturate: 95, sepia: 0, invert: 0 }],
  ['Night', { brightness: 86, contrast: 105, saturate: 88, sepia: 28, invert: 0 }],
  ['Dark slides', { brightness: 92, contrast: 112, saturate: 90, sepia: 8, invert: 100 }],
  ['Cinema', { brightness: 98, contrast: 118, saturate: 122, sepia: 4, invert: 0 }],
];
const FILTERS = [
  ['brightness', 'Brightness', 50, 180],
  ['contrast', 'Contrast', 50, 180],
  ['saturate', 'Colour', 0, 200],
  ['sepia', 'Warmth', 0, 100],
  ['zoom', 'Zoom', 100, 200],
] as const;

const Slider: React.FC<{ label: string; value: number; min: number; max: number; step?: number; onChange: (value: number) => void }> = ({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
}) => (
  <label className="study-slider">
    <span>{label}</span>
    <b className="num">{value}%</b>
    <input type="range" min={min} max={max} step={step} value={value} onChange={(event) => onChange(Number(event.target.value))} />
  </label>
);

const FxTab: React.FC<StudySidebarProps> = ({ settings, onUpdateSettings, onAdaptive, playing, getBars }) => {
  const { audioEq: eq, filters } = settings;
  const setEq = (patch: Partial<AudioEqSettings>) => onUpdateSettings((s) => ({ ...s, audioEq: { ...s.audioEq, enabled: true, ...patch } }));
  const setFilters = (patch: Partial<VideoFilters>) => onUpdateSettings((s) => ({ ...s, filters: { ...s.filters, ...patch } }));

  const [bars, setBars] = useState<number[]>([]);
  useEffect(() => {
    if (!playing) return setBars([]);
    const timer = window.setInterval(() => setBars(getBars()), 100);
    return () => window.clearInterval(timer);
  }, [playing, getBars]);

  return (
    <>
      <section className="study-box">
        <header>
          <h3>Sound</h3>
          <button
            type="button"
            className="btn is-small is-flat"
            onClick={() => onUpdateSettings((s) => ({ ...s, audioEq: { ...DEFAULT_AUDIO_EQ, silenceSkip: s.audioEq.silenceSkip } }))}
          >
            <RotateCcw size={14} /> Reset
          </button>
        </header>
        {bars.length > 0 && (
          <div className="study-bars" aria-hidden="true">
            {bars.map((bar, i) => (
              <span key={i} style={{ height: `${Math.max(6, bar * 100)}%` }} />
            ))}
          </div>
        )}
        <Slider label="Louder" min={50} max={300} step={5} value={eq.volumeBoost} onChange={(volumeBoost) => setEq({ volumeBoost })} />
        <div className="study-chips">
          {Object.entries(EQ_PRESETS).map(([id, preset]) => (
            <button
              key={id}
              type="button"
              className={`chip ${eq.preset === id ? 'is-yellow' : ''}`}
              aria-pressed={eq.preset === id}
              onClick={() => setEq({ preset: id, bands: [...preset.bands] })}
            >
              {preset.label}
            </button>
          ))}
        </div>
        <div className="study-eq">
          {EQ_FREQUENCIES.map((hz, i) => (
            <label key={hz}>
              <b className="num">{eq.bands[i] > 0 ? `+${eq.bands[i]}` : eq.bands[i]}</b>
              <input
                type="range"
                min={-12}
                max={12}
                value={eq.bands[i]}
                aria-label={`${hz} Hz`}
                onChange={(event) => {
                  const bands = [...eq.bands] as AudioEqSettings['bands'];
                  bands[i] = Number(event.target.value);
                  setEq({ preset: 'custom', bands });
                }}
              />
              <small className="num">{hz >= 1000 ? `${Number((hz / 1000).toFixed(1))}k` : hz}</small>
            </label>
          ))}
        </div>
        <SwitchRow label="Smart Adaptive speed" on={eq.silenceSkip} onChange={onAdaptive} />
        <SwitchRow label="Same sound in both ears" on={eq.mono} onChange={(mono) => setEq({ mono })} />
      </section>

      <section className="study-box">
        <header>
          <h3>Picture</h3>
          <button type="button" className="btn is-small is-flat" onClick={() => onUpdateSettings((s) => ({ ...s, filters: DEFAULT_VIDEO_FILTERS }))}>
            <RotateCcw size={14} /> Reset
          </button>
        </header>
        <div className="study-chips">
          {PICTURES.map(([label, look]) => {
            const on = Object.entries(look).every(([key, value]) => filters[key as keyof VideoFilters] === value);
            return (
              <button key={label} type="button" className={`chip ${on ? 'is-yellow' : ''}`} aria-pressed={on} onClick={() => setFilters(look)}>
                {label}
              </button>
            );
          })}
        </div>
        {FILTERS.map(([key, label, min, max]) => (
          <Slider key={key} label={label} min={min} max={max} value={filters[key]} onChange={(value) => setFilters({ [key]: value })} />
        ))}
        <div className="study-two">
          <button
            type="button"
            className="btn is-small"
            onClick={() => setFilters({ rotate: ((filters.rotate + 90) % 360) as VideoFilters['rotate'] })}
          >
            <RotateCw size={15} /> Rotate {filters.rotate}°
          </button>
          <button type="button" className="btn is-small" aria-pressed={filters.flipH} onClick={() => setFilters({ flipH: !filters.flipH })}>
            <FlipHorizontal2 size={15} /> Mirror
          </button>
        </div>
      </section>
    </>
  );
};

/* ---------- Timer ---------- */

const TimerTab: React.FC<{ timer: StudyTimer }> = ({ timer }) => {
  const { durationMin, remainingSec, running, pauseOnEnd } = useTimer(timer, (t) => t);
  const [minutes, setMinutes] = useState('');
  const wanted = Math.round(Number(minutes));
  return (
    <section className="study-box">
      <div className="study-clock num" data-testid="study-timer-readout">
        {formatTime(remainingSec)}
        <span className="meter">
          <span style={{ width: `${(remainingSec / Math.max(1, durationMin * 60)) * 100}%` }} />
        </span>
      </div>
      <div className="study-two">
        <button type="button" className={`btn ${running ? '' : 'is-yellow'}`} onClick={timer.toggle}>
          {running ? <PauseIcon size={16} /> : <PlayIcon size={16} />} {running ? 'Pause' : 'Start'}
        </button>
        <button type="button" className="btn" onClick={timer.reset}>
          <RotateCcw size={16} /> Reset
        </button>
      </div>
      <div className="study-chips">
        {[15, 25, 45, 60, 90].map((m) => (
          <button
            key={m}
            type="button"
            className={`chip ${durationMin === m ? 'is-yellow' : ''}`}
            aria-pressed={durationMin === m}
            onClick={() => timer.setMinutes(m)}
          >
            {m} min
          </button>
        ))}
      </div>
      <form
        className="study-minutes"
        onSubmit={(event) => {
          event.preventDefault();
          if (wanted < 1) return;
          timer.setMinutes(wanted);
          setMinutes('');
        }}
      >
        <input
          className="field"
          type="number"
          inputMode="numeric"
          min={1}
          value={minutes}
          placeholder="Other minutes"
          aria-label="Minutes"
          data-testid="custom-timer-input"
          onChange={(event) => setMinutes(event.target.value)}
        />
        <button type="submit" className="btn" disabled={!(wanted >= 1)} data-testid="custom-timer-set-btn">
          Set
        </button>
      </form>
      <SwitchRow label="Pause the video when the time is over" on={pauseOnEnd} onChange={timer.setPauseOnEnd} />
    </section>
  );
};
