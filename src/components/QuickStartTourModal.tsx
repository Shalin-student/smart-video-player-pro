import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  Brain,
  FolderLock,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';

interface QuickStartTourModalProps {
  onClose: () => void;
  onOpenImport: () => void;
  onOpenFlashcards: () => void;
}

const TOUR_STEPS = [
  {
    badge: 'STEP 01 · IMPORT',
    accent: '#1e4ee8',
    bg: '#dbeafe',
    icon: <FolderLock size={26} color="#000" />,
    title: 'Drop Any Video Folder or YouTube Link',
    desc: 'Local videos and study notes stay on this device; online URLs connect to their hosts. Link an entire course folder once — subfolders automatically become chapters, matching .srt/.vtt subtitles attach automatically, and IndexedDB remembers your folder handle across reloads.',
    tips: [
      'Drag & drop .mp4, .webm, .mkv, or .srt files right onto the video player',
      'Click "Import" → "Link Persistent Folder" to keep local access across reloads',
      'Paste any YouTube or direct video URL into any playlist',
    ],
  },
  {
    badge: 'STEP 02 · SUPER-CHARGED PLAYBACK',
    accent: '#ffe033',
    bg: '#fff8cc',
    icon: <Zap size={26} color="#000" />,
    title: 'Master Lectures Twice as Fast',
    desc: 'Built for deep study without friction. Hold Space for instant 2× speed, turn on Smart Silence Skipper to breeze past pauses, or boost quiet audio up to 300% with the 5-Band Web Audio EQ.',
    tips: [
      'Tap Space to Play/Pause · Hold Space (>0.2s) for temporary 2.0× speed',
      'Press "/" to search spoken subtitle words right over the video',
      'Press "[" and "]" to loop tricky concepts · "," and "." to step frame-by-frame',
    ],
  },
  {
    badge: 'STEP 03 · VISUAL NOTES & 3D FLASHCARDS',
    accent: '#ff6b9d',
    bg: '#fce7f3',
    icon: <Brain size={26} color="#000" />,
    title: 'Turn Video Moments Into Memory',
    desc: 'Press B anytime to capture a Visual Bookmark complete with a frame screenshot. Turn any bookmark into a 3D Active-Recall Flashcard with 1 click, quiz yourself inside the player, or export to Markdown & Anki CSV.',
    tips: [
      'Enable "Auto-Pause While Typing" in Notes so you never miss a sentence',
      'Open the Cards tab to flip 3D flashcards and jump straight to that second',
      'Press Shift+S to download an HD PNG snapshot with subtitles burned in',
    ],
  },
  {
    badge: 'STEP 04 · HABITS & FLOATING MINI-PLAYER',
    accent: '#4ade80',
    bg: '#dcfce7',
    icon: <Sparkles size={26} color="#000" />,
    title: 'Stay Consistent Without Interruptions',
    desc: 'Press X when you finish a lesson to light up your Streak badge and 365-Day Heatmap. Switch to Analytics or Bulk Planner anytime — the Floating Mini-Player keeps your video & EQ playing seamlessly in the corner.',
    tips: [
      'Press Ctrl+K anywhere to jump to any lesson, note, or spoken subtitle cue',
      'Schedule multiple lessons at once in the Study Planner calendar',
      'Switch themes anytime: Obsidian · Alabaster · Neobrutal · OLED',
    ],
  },
];

export const QuickStartTourModal: React.FC<QuickStartTourModalProps> = ({
  onClose,
  onOpenImport,
  onOpenFlashcards,
}) => {
  const [stepIdx, setStepIdx] = useState(0);
  const step = TOUR_STEPS[stepIdx];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card"
        style={{ maxWidth: 620, padding: 0, overflow: 'hidden' }}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Quick Start Beginner Tour"
      >
        {/* Color-Blocked Header */}
        <div
          style={{
            padding: '16px 20px',
            background: step.accent,
            color: step.accent === '#1e4ee8' ? '#ffffff' : '#000000',
            borderBottom: '3px solid #000000',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div
              style={{
                width: 44,
                height: 44,
                background: '#ffffff',
                border: '3px solid #000000',
                boxShadow: '3px 3px 0 #000000',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              {step.icon}
            </div>
            <div>
              <div style={{ fontSize: 11, fontWeight: 900, letterSpacing: '0.06em', opacity: 0.9 }}>{step.badge}</div>
              <h2 style={{ margin: '2px 0 0', fontSize: 18, fontWeight: 900, color: 'inherit' }}>{step.title}</h2>
            </div>
          </div>
          <button className="icon-btn" onClick={onClose} title="Close Tour">
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        <div style={{ padding: 22, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <p style={{ margin: 0, fontSize: 14, lineHeight: 1.6, color: 'var(--text-primary)', fontWeight: 500 }}>
            {step.desc}
          </p>

          <div
            style={{
              padding: 14,
              background: 'var(--bg-subtle)',
              border: '2.5px solid var(--border-strong)',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div style={{ fontSize: 11.5, fontWeight: 900, textTransform: 'uppercase', color: 'var(--text-bright)' }}>
              Quick Pro Tips
            </div>
            {step.tips.map((tip) => (
              <div key={tip} style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: 13, color: 'var(--text-primary)' }}>
                <Bookmark size={14} style={{ flexShrink: 0, marginTop: 3, color: 'var(--accent)' }} />
                <span>{tip}</span>
              </div>
            ))}
          </div>

          {/* Step Dots + Footer Controls */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, paddingTop: 6, flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', gap: 6 }}>
              {TOUR_STEPS.map((_, idx) => (
                <button
                  key={idx}
                  onClick={() => setStepIdx(idx)}
                  aria-label={`Go to step ${idx + 1}`}
                  style={{
                    width: idx === stepIdx ? 26 : 12,
                    height: 12,
                    border: '2px solid var(--border-strong)',
                    background: idx === stepIdx ? 'var(--accent-strong)' : 'var(--bg-subtle)',
                    transition: 'width 0.16s ease',
                    padding: 0,
                  }}
                />
              ))}
            </div>

            <div style={{ display: 'flex', gap: 8 }}>
              {stepIdx > 0 && (
                <button className="btn-secondary" style={{ height: 34 }} onClick={() => setStepIdx((i) => i - 1)}>
                  <ArrowLeft size={14} /> Back
                </button>
              )}
              {stepIdx === 0 && (
                <button
                  className="btn-secondary"
                  style={{ height: 34 }}
                  onClick={() => {
                    onClose();
                    onOpenImport();
                  }}
                >
                  Import Now
                </button>
              )}
              {stepIdx === 2 && (
                <button
                  className="btn-secondary"
                  style={{ height: 34 }}
                  onClick={() => {
                    onClose();
                    onOpenFlashcards();
                  }}
                >
                  Open Flashcards
                </button>
              )}
              {stepIdx < TOUR_STEPS.length - 1 ? (
                <button className="btn-primary" style={{ height: 34 }} onClick={() => setStepIdx((i) => i + 1)}>
                  Next <ArrowRight size={14} />
                </button>
              ) : (
                <button className="btn-primary" style={{ height: 34 }} onClick={onClose}>
                  Start Learning!
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
