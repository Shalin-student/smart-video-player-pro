import React from 'react';
import { ArrowLeft, Check, Keyboard, Menu, ShieldCheck, Sparkles } from 'lucide-react';

const SHORTCUT_GROUPS = [
  {
    title: 'Playback & Navigation',
    items: [
      ['Space (Tap / Hold)', 'Play/Pause on tap · Hold for 2.0× Temp Speed'],
      ['K', 'Play or Pause'],
      ['X', 'Mark Lesson Completed / Unwatched'],
      ['J / L', 'Rewind or Forward 10 seconds'],
      ['← / →', 'Rewind or Forward 5 seconds'],
      [', / .', 'Step Backward or Forward 1 Frame (paused)'],
      ['0 – 9', 'Jump to 0% – 90% of video'],
      ['P / N', 'Previous or Next lesson in playlist'],
    ],
  },
  {
    title: 'Speed, Audio & Looping',
    items: [
      ['< / >', 'Decrease or Increase speed (±0.25x, up to 4.0x)'],
      ['↑ / ↓', 'Volume Up or Down (±5%)'],
      ['Shift + ↑ / ↓', 'Brightness Up or Down (±5%)'],
      ['M', 'Mute / Unmute'],
      ['[ / ]', 'Set A-B Repeat Start (A) and End (B)'],
      ['\\', 'Clear A-B Segment Loop'],
    ],
  },
  {
    title: 'Fullscreen Studio & Viewport',
    items: [
      ['B', 'Pause & open Large Note Box → saves to Studio Tools'],
      ['Shift + S', 'Save HD PNG Frame Snapshot'],
      ['Wheel (L / R)', 'Scroll left half = Brightness · right half = Volume'],
      ['I', 'Picture-in-Picture / Floating Mini-Player'],
      ['T', 'Theater / Cinema Mode'],
      ['F', 'Toggle Fullscreen (Pause opens Left Studio & Right Paint)'],
      ['D', 'Toggle Playback Telemetry (Stats for Nerds)'],
      ['Ctrl + K', 'Global Command Palette (videos, notes, speed, themes)'],
      ['?', 'Open Keyboard Shortcuts Guide'],
    ],
  },
];

const COMPARISON_ROWS = [
  ['Local Folder Persistence', 'Breaks silently after reload (ephemeral webkitdirectory)', 'File System Access API + IndexedDB handles with 1-click Re-Grant'],
  ['Navigation & Mini-Player', 'Stuck on / route; playback dies when visiting Analytics', 'URL Hash Deep-Linking + Floating Persistent Mini-Player across all views'],
  ['Subtitle Auto-Matching', 'Must manually load .srt/.vtt inside player', 'Auto-pairs matching .srt/.vtt files + Floating In-Video Search + Full Transcript'],
  ['Audio Engine', 'Basic HTML5 volume slider', 'Web Audio 5-Band EQ, 300% Volume Boost, Mono fix & Live Spectrum'],
  ['Adaptive Speed & Ergonomics', 'Smart Adaptive toggle + Hold Space 2x', 'Hold Space 2x + Smart Adaptive Speech Pace (1.0×–2.0×) + 0.25×–4.0× fine slider'],
  ['Timeline & Looping', 'Basic scrub bar, no A-B repeat', 'Live frame hover thumbnails + A-B loop + bookmark/chapter pins'],
  ['Video Filters & Transform', 'Not available', 'Brightness, Contrast, Saturation, Night Study, Whiteboard+, Zoom, Rotate, Mirror'],
  ['Bookmarks & Notes', 'Text bookmarks only (0:00 bug)', 'Auto frame thumbnails, bookmark-to-bookmark loop, Markdown export & PNG Snapshot'],
  ['Analytics & Study Planner', 'Failure Rate bug (100% on 0 tasks), KPI overlap', 'Accurate KPIs, Bulk Multi-Video Scheduler, 365-Day Heatmap & Storage Manager'],
  ['Themes & Polish', 'Single look + mojibake shortcut arrows', 'Studio Obsidian + Alabaster Light + Neobrutalism + Pure OLED + Zero-mojibake UTF-8 UI'],
];

export const DocsAndShortcutsView: React.FC<{ onGoHome?: () => void; onOpenQuickMenu?: () => void }> = ({
  onGoHome,
  onOpenQuickMenu,
}) => {
  return (
    <div className="sp-subpage">
      <header className="sp-subpage-banner">
        <div className="sp-subpage-banner-inner">
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
            {onGoHome && (
              <button className="sp-btn-white" onClick={onGoHome}>
                <ArrowLeft size={15} /> HOME
              </button>
            )}
            <div>
              <h1 style={{ margin: 0, fontSize: 26, fontWeight: 900, color: '#ffffff' }}>SHORTCUTS & GUIDE</h1>
              <div style={{ fontSize: 13, color: 'rgba(255,255,255,0.88)', marginTop: 2 }}>
                Every keyboard shortcut, local-first architecture detail, and Pro upgrade.
              </div>
            </div>
          </div>
          {onOpenQuickMenu && (
            <button className="sp-btn-square-white" onClick={onOpenQuickMenu} title="Open Quick Menu" aria-label="Open menu">
              <Menu size={17} />
            </button>
          )}
        </div>
      </header>
      <div className="page-container">

      {/* Shortcuts Grid */}
      <div className="card" style={{ marginBottom: 22 }}>
        <div className="card-title" style={{ marginBottom: 14 }}>
          <Keyboard size={17} color="var(--accent)" /> Unified Conflict-Free Keyboard Shortcuts
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 16 }}>
          {SHORTCUT_GROUPS.map((group) => (
            <div key={group.title} style={{ padding: 12, borderRadius: 11, background: 'var(--bg-subtle)', border: '1px solid var(--border-subtle)' }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--accent-ink)', marginBottom: 10 }}>{group.title}</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                {group.items.map(([key, desc]) => (
                  <div key={key} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, fontSize: 12.5 }}>
                    <span className="kbd">{key}</span>
                    <span style={{ color: 'var(--text-primary)', textAlign: 'right' }}>{desc}</span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Comparison Table */}
      <div className="card" style={{ marginBottom: 22, overflowX: 'auto' }}>
        <div className="card-title" style={{ marginBottom: 12 }}>
          <Sparkles size={17} color="var(--teal)" /> Smart Video Player v1 vs. Pro v2 Upgrades
        </div>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
          <thead>
            <tr style={{ borderBottom: '1px solid var(--border-strong)', textAlign: 'left', color: 'var(--text-muted)' }}>
              <th style={{ padding: '10px 12px' }}>Capability</th>
              <th style={{ padding: '10px 12px' }}>Original Docs Site (v1)</th>
              <th style={{ padding: '10px 12px', color: 'var(--teal)' }}>Smart Video Player Pro (v2)</th>
            </tr>
          </thead>
          <tbody>
            {COMPARISON_ROWS.map(([cap, v1, v2]) => (
              <tr key={cap} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                <td style={{ padding: '10px 12px', fontWeight: 600, color: 'var(--text-bright)' }}>{cap}</td>
                <td style={{ padding: '10px 12px', color: 'var(--text-muted)' }}>{v1}</td>
                <td style={{ padding: '10px 12px', color: 'var(--text-primary)' }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <Check size={14} color="var(--success)" style={{ flexShrink: 0 }} /> {v2}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Privacy Card */}
      <div className="card">
        <div className="card-title">
          <ShieldCheck size={17} color="var(--success)" /> Local-First Privacy Guarantee
        </div>
        <p style={{ margin: '6px 0 0', fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.6 }}>
          Local videos and study notes stay on this device — zero accounts, zero telemetry servers, and zero file uploads. Playlists, watch progress, visual bookmarks, study plans, and EQ presets are stored locally in IndexedDB. You can download and restore a JSON backup in See My Progress → Storage. Online videos (YouTube or direct URLs) connect directly to their hosts, and in-browser Frame OCR downloads its language data pack on first use.
        </p>
      </div>
      </div>
    </div>
  );
};
