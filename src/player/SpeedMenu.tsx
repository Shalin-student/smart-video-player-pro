import React, { useSyncExternalStore } from 'react';
import { Bookmark, Sliders, Timer, TriangleAlert, Zap } from 'lucide-react';
import { StudyTimer, useTimer } from '../app/StudyTimer';
import { SwitchRow } from '../components/SwitchRow';
import { formatTime } from '../utils/format';
import { AdaptiveDriver, AdaptiveReason, AdaptiveStatus } from './adaptive/AdaptiveDriver';
import { SpeedController } from './speed/SpeedController';
import { formatSpeed, useSpeed } from './speed/useSpeed';
import type { StudyTab } from './StudySidebar';

export const SPEED_OPTIONS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4];

export interface PlayerToggle {
  label: string;
  note?: React.ReactNode;
  on: boolean;
  onChange: (on: boolean) => void;
}

interface SpeedPickerProps {
  speed: SpeedController;
  adaptive: AdaptiveDriver;
  adaptiveOn: boolean;
  isYouTube: boolean;
  onPick: (rate: number) => void;
  onAdaptive: (on: boolean) => void;
}

interface SpeedMenuProps extends SpeedPickerProps {
  toggles: PlayerToggle[];
  timer: StudyTimer;
  monkSwitch: React.ReactNode;
  onTools: (tab: StudyTab) => void;
}

/** The speed is right in the player, but the video really runs at another one. */
export const heldText = (real: number) => `Something in this browser holds the video at ${formatSpeed(real)}.`;

const REASONS: Record<AdaptiveReason, string> = {
  writing: 'The teacher writes: a little slower',
  facing: 'The teacher looks at you: faster',
  other: 'Tuned to this teacher',
  quiet: 'Nobody talks: fastest',
  repeated: 'Once more, slowly',
};

function adaptiveText(status: AdaptiveStatus): string {
  switch (status.state) {
    case 'off':
      return 'Slower while the teacher writes, faster when he looks at you';
    case 'reading':
      return `Listening ahead… ${status.percent}%`;
    case 'ready':
      return status.now ? REASONS[status.now] : 'Tuned to this teacher';
    case 'captions':
      return 'Following the captions';
    case 'unavailable':
      return {
        'no-sound': 'This video has no sound',
        'cannot-read': 'Cannot read the sound of this video',
        'needs-captions': 'Add captions (.srt / .vtt) to use it here',
      }[status.why];
  }
}

export const AdaptiveSwitch: React.FC<{ adaptive: AdaptiveDriver; on: boolean; onChange: (on: boolean) => void }> = ({ adaptive, on, onChange }) => {
  const status = useSyncExternalStore(adaptive.subscribe, adaptive.getStatus);
  return (
    <SwitchRow
      testId="smart-adaptive-toggle"
      on={on}
      onChange={onChange}
      label={
        <>
          <Zap size={15} /> Smart Adaptive
        </>
      }
      note={
        <small data-testid="smart-adaptive-status" aria-live="polite">
          {adaptiveText(status)}
        </small>
      }
    />
  );
};

/** All speeds, and Smart Adaptive. */
export const SpeedPicker: React.FC<SpeedPickerProps> = ({ speed, adaptive, adaptiveOn, isYouTube, onPick, onAdaptive }) => {
  const rate = useSpeed(speed, (s) => s.rate);
  const manual = useSpeed(speed, (s) => s.manual);
  const heldAt = useSpeed(speed, (s) => s.heldAt);
  return (
    <>
      <div className="popover-head">
        <span>Speed</span>
        <span className="num">{formatSpeed(rate)}</span>
      </div>
      {heldAt !== null && (
        <div className="speed-held" role="alert" data-testid="speed-held">
          <strong>
            <TriangleAlert size={16} /> {heldText(heldAt)}
          </strong>
          <p>
            Mostly it is a browser extension for video speed. Click the puzzle piece at the top right of the browser, switch that extension off for
            this page and load the page again.
          </p>
        </div>
      )}
      <div className="speed-grid">
        {SPEED_OPTIONS.map((option) => (
          <button
            key={option}
            type="button"
            disabled={isYouTube && option > 2}
            data-testid={`speed-opt-${option}`}
            aria-pressed={!adaptiveOn && Math.abs(manual - option) < 0.01}
            title={isYouTube && option > 2 ? 'YouTube allows up to 2×' : undefined}
            onClick={() => onPick(option)}
          >
            {option}×
          </button>
        ))}
      </div>
      <AdaptiveSwitch adaptive={adaptive} on={adaptiveOn} onChange={onAdaptive} />
    </>
  );
};

export const SpeedMenu: React.FC<SpeedMenuProps> = ({ toggles, timer, monkSwitch, onTools, ...picker }) => {
  const left = useTimer(timer, (t) => (t.running ? t.remainingSec : null));
  return (
    <>
      <SpeedPicker {...picker} />
      {monkSwitch}
      {toggles.map((toggle) => (
        <SwitchRow key={toggle.label} {...toggle} />
      ))}
      <div className="tools-row">
        <button type="button" onClick={() => onTools('notes')}>
          <Bookmark size={17} /> Notes
        </button>
        <button type="button" onClick={() => onTools('fx')}>
          <Sliders size={17} /> Picture, sound
        </button>
        <button type="button" onClick={() => onTools('timer')}>
          <Timer size={17} /> {left === null ? 'Timer' : <span className="num">{formatTime(left)}</span>}
        </button>
      </div>
    </>
  );
};
