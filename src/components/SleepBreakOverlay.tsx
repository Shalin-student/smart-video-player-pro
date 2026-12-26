import React, { useEffect, useState } from 'react';
import { Coffee, Footprints, PauseCircle, Play, PlusCircle, Sparkles, UtensilsCrossed, X } from 'lucide-react';
import { formatTime } from '../utils/format';

interface SleepBreakOverlayProps {
  /** Completed timer duration in minutes (shown in headline context) */
  durationMin: number;
  /** True when rendered inside the native Fullscreen container so it fills 100% of the monitor */
  containedInStage?: boolean;
  /** Dismiss overlay while keeping video completely paused */
  onStayPaused: () => void;
  /** Dismiss overlay and immediately resume playback */
  onResumeVideo: () => void;
  /** Start a fresh +15 minute study timer, dismiss overlay, and resume */
  onExtend15Min: () => void;
}

const BURST_PARTICLES: { tx: string; ty: string; size: number; color: string; delay: string; dur: string }[] = [
  { tx: '-340px', ty: '-210px', size: 11, color: '#ffe033', delay: '0.02s', dur: '1.15s' },
  { tx: '-270px', ty: '-260px', size: 8, color: '#60a5fa', delay: '0.06s', dur: '1.05s' },
  { tx: '-140px', ty: '-280px', size: 12, color: '#34d399', delay: '0.04s', dur: '1.22s' },
  { tx: '20px', ty: '-295px', size: 9, color: '#ffe033', delay: '0.07s', dur: '1.1s' },
  { tx: '170px', ty: '-275px', size: 13, color: '#ff6b35', delay: '0.03s', dur: '1.2s' },
  { tx: '295px', ty: '-225px', size: 8, color: '#a78bfa', delay: '0.09s', dur: '1.08s' },
  { tx: '375px', ty: '-125px', size: 11, color: '#34d399', delay: '0.05s', dur: '1.18s' },
  { tx: '395px', ty: '18px', size: 10, color: '#ffe033', delay: '0.08s', dur: '1.12s' },
  { tx: '360px', ty: '150px', size: 12, color: '#60a5fa', delay: '0.03s', dur: '1.25s' },
  { tx: '260px', ty: '245px', size: 9, color: '#ff6b35', delay: '0.06s', dur: '1.14s' },
  { tx: '120px', ty: '280px', size: 11, color: '#ffe033', delay: '0.04s', dur: '1.2s' },
  { tx: '-30px', ty: '290px', size: 8, color: '#34d399', delay: '0.1s', dur: '1.06s' },
  { tx: '-180px', ty: '265px', size: 13, color: '#a78bfa', delay: '0.03s', dur: '1.22s' },
  { tx: '-295px', ty: '205px', size: 9, color: '#ff6b35', delay: '0.07s', dur: '1.12s' },
  { tx: '-375px', ty: '95px', size: 11, color: '#ffe033', delay: '0.05s', dur: '1.18s' },
  { tx: '-390px', ty: '-45px', size: 10, color: '#34d399', delay: '0.08s', dur: '1.1s' },
  { tx: '-210px', ty: '-130px', size: 7, color: '#ffffff', delay: '0.12s', dur: '0.95s' },
  { tx: '220px', ty: '130px', size: 7, color: '#ffffff', delay: '0.11s', dur: '0.98s' },
];

/** Gentle ascending harmonic chime synthesized with Web Audio API (zero external assets) */
function playGentleBreakChime(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = [523.25, 659.25, 783.99, 987.77]; // C5, E5, G5, B5 warm major-7th arpeggio
    const now = ctx.currentTime + 0.03;

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = idx === notes.length - 1 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.11);

      gain.gain.setValueAtTime(0.0001, now + idx * 0.11);
      gain.gain.exponentialRampToValueAtTime(0.09, now + idx * 0.11 + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.11 + 0.95);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.11);
      osc.stop(now + idx * 0.11 + 1.0);
    });

    window.setTimeout(() => {
      ctx.close().catch(() => {});
    }, 1800);
  } catch {
    // Audio playback may be blocked if no user gesture yet — ignore gracefully
  }
}

export const SleepBreakOverlay: React.FC<SleepBreakOverlayProps> = ({
  durationMin,
  containedInStage = false,
  onStayPaused,
  onResumeVideo,
  onExtend15Min,
}) => {
  const [breakSeconds, setBreakSeconds] = useState(0);

  useEffect(() => {
    playGentleBreakChime();
    const id = window.setInterval(() => {
      setBreakSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onStayPaused();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onStayPaused]);

  return (
    <div
      className={`sbo-overlay ${containedInStage ? 'is-contained' : 'is-fixed'}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="sbo-main-title"
      data-testid="sleep-break-overlay"
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
    >
      {/* Layer 1: Center-origin atmospheric aura + rotating light rays + triple shockwaves */}
      <div className="sbo-fx-stage" aria-hidden="true">
        <div className="sbo-rays" />
        <div className="sbo-portal-flash" />
        <div className="sbo-ring sbo-ring-1" />
        <div className="sbo-ring sbo-ring-2" />
        <div className="sbo-ring sbo-ring-3" />
        {BURST_PARTICLES.map((p, idx) => (
          <span
            key={idx}
            className="sbo-particle"
            style={
              {
                '--tx': p.tx,
                '--ty': p.ty,
                '--psize': `${p.size}px`,
                '--pcolor': p.color,
                '--pdelay': p.delay,
                '--pdur': p.dur,
              } as React.CSSProperties
            }
          />
        ))}
      </div>

      {/* Layer 2: Inside-out 3D spring centerpiece card */}
      <div className="sbo-card-shell">
        <div className="sbo-card-border-spin" aria-hidden="true" />
        <div className="sbo-card">
          <button
            type="button"
            className="sbo-close-x"
            onClick={onStayPaused}
            title="Dismiss (video stays paused)"
            aria-label="Dismiss break reminder"
          >
            <X size={18} />
          </button>

          {/* Status Pill */}
          <div className="sbo-pill">
            <span className="sbo-pill-dot" />
            <Sparkles size={13} />
            <span>SLEEP TIMER COMPLETE · SCREEN PAUSED</span>
          </div>

          {/* Kinetic Hero Heading */}
          <div className="sbo-title-mask">
            <h2 id="sbo-main-title" className="sbo-title">
              TAKE A BREAK!
            </h2>
          </div>

          <p className="sbo-subtitle">
            Your <strong>{durationMin} min</strong> session is done — video paused automatically so you can recharge.
          </p>

          {/* 3 Staggered Inside-Out Wellness Cards */}
          <div className="sbo-pillars">
            <div className="sbo-pillar sbo-pillar-1">
              <div className="sbo-pillar-icon-wrap">
                <Coffee size={26} strokeWidth={2.3} />
              </div>
              <div className="sbo-pillar-label">KEEP BREAK</div>
              <div className="sbo-pillar-desc">Rest your eyes &amp; step away from the screen</div>
            </div>

            <div className="sbo-pillar sbo-pillar-2">
              <div className="sbo-pillar-icon-wrap">
                <UtensilsCrossed size={26} strokeWidth={2.3} />
              </div>
              <div className="sbo-pillar-label">EAT FOOD</div>
              <div className="sbo-pillar-desc">Refuel with a meal, snack &amp; drink water</div>
            </div>

            <div className="sbo-pillar sbo-pillar-3">
              <div className="sbo-pillar-icon-wrap">
                <Footprints size={26} strokeWidth={2.3} />
              </div>
              <div className="sbo-pillar-label">GO TO WALK</div>
              <div className="sbo-pillar-desc">Stretch your legs &amp; move for 5–10 minutes</div>
            </div>
          </div>

          {/* Live Break Counter */}
          <div className="sbo-break-clock" data-testid="sleep-break-elapsed">
            <span className="sbo-clock-pulse" />
            Break elapsed: <strong>{formatTime(breakSeconds)}</strong>
          </div>

          {/* Action Controls */}
          <div className="sbo-actions">
            <button
              type="button"
              className="sbo-btn sbo-btn-primary"
              onClick={onStayPaused}
              data-testid="sleep-break-stay-paused"
            >
              <PauseCircle size={17} />
              <span>Keep Screen Paused</span>
            </button>
            <button
              type="button"
              className="sbo-btn sbo-btn-cobalt"
              onClick={onExtend15Min}
              data-testid="sleep-break-extend-15"
            >
              <PlusCircle size={17} />
              <span>+15 Min &amp; Resume</span>
            </button>
            <button
              type="button"
              className="sbo-btn sbo-btn-ghost"
              onClick={onResumeVideo}
              data-testid="sleep-break-resume"
            >
              <Play size={16} />
              <span>Resume Video</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
