import React from 'react';
import { BookOpen, Captions, Crop, Settings } from 'lucide-react';
import { PlaybackClock } from './clock';
import { ExpandIcon, NextIcon, PauseIcon, PlayIcon, PreviousIcon, ShrinkIcon } from './icons';
import { SpeedController } from './speed/SpeedController';
import { formatSpeed, useSpeed } from './speed/useSpeed';
import { TimeLabel } from './StageParts';

interface PhoneControlsProps {
  clock: PlaybackClock;
  speed: SpeedController;
  visible: boolean;
  playing: boolean;
  adaptiveOn: boolean;
  captionsOn: boolean;
  fullscreen: boolean;
  hasPrevious: boolean;
  hasNext: boolean;
  /** The buttons for repeating a part. They take the place of the time. */
  repeat: React.ReactNode;
  /** The student looks for the start or the end of that part, so the picture stays bright. */
  isMarking: boolean;
  timeline: React.ReactNode;
  onTogglePlay: () => void;
  onPrevious: () => void;
  onNext: () => void;
  onCut: () => void;
  onNotebook: () => void;
  onCaptions: () => void;
  onSettings: () => void;
  onFullscreen: () => void;
}

/** The player on phones and in small windows: large round buttons on the picture itself. */
export const PhoneControls: React.FC<PhoneControlsProps> = (p) => {
  const badge = useSpeed(p.speed, (s) => (p.adaptiveOn ? 'AUTO' : formatSpeed(s.manual)));
  return (
    <div
      className={`phone ${p.visible ? '' : 'is-hidden'} ${p.repeat ? 'has-repeat' : ''} ${p.isMarking ? 'is-marking' : ''}`}
      data-testid="player-controls"
    >
      <div className="phone-top">
        <button type="button" className="phone-btn" aria-label="Cut for the notebook" data-testid="cut-button" onClick={p.onCut}>
          <Crop size={21} strokeWidth={2.4} />
        </button>
        <button type="button" className="phone-btn" aria-label="Notebook" data-testid="enter-notebook-mode-btn" onClick={p.onNotebook}>
          <BookOpen size={21} strokeWidth={2.4} />
        </button>
        <button type="button" className="phone-btn" aria-label="Captions" aria-pressed={p.captionsOn} onClick={p.onCaptions}>
          <Captions size={22} strokeWidth={2.4} />
        </button>
        <button type="button" className="phone-btn" aria-label="Settings" data-testid="settings-button" onClick={p.onSettings}>
          <Settings size={22} strokeWidth={2.4} />
        </button>
      </div>
      <div className="phone-middle">
        <button type="button" className="phone-round" aria-label="Previous lecture" disabled={!p.hasPrevious} onClick={p.onPrevious}>
          <PreviousIcon size={24} />
        </button>
        <button
          type="button"
          className="phone-round is-play"
          aria-label={p.playing ? 'Pause' : 'Play'}
          data-testid="play-button"
          onClick={p.onTogglePlay}
        >
          {p.playing ? <PauseIcon size={34} /> : <PlayIcon size={34} />}
        </button>
        <button type="button" className="phone-round" aria-label="Next lecture" data-testid="next-button" disabled={!p.hasNext} onClick={p.onNext}>
          <NextIcon size={24} />
        </button>
      </div>
      <div className="phone-bottom">
        {p.repeat || <TimeLabel clock={p.clock} asleep={!p.visible} />}
        {badge !== '1×' && (
          <span className="bar-badge num" data-testid="speed-badge">
            {badge}
          </span>
        )}
        <button
          type="button"
          className="phone-btn"
          aria-label={p.fullscreen ? 'Leave fullscreen' : 'Fullscreen'}
          data-testid="fullscreen-button"
          onClick={p.onFullscreen}
        >
          {p.fullscreen ? <ShrinkIcon size={22} /> : <ExpandIcon size={22} />}
        </button>
      </div>
      {p.timeline}
    </div>
  );
};
