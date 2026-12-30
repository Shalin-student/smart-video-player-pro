import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Coffee, Footprints, GlassWater, Play } from 'lucide-react';
import '../styles/break.css';
import { formatTime } from '../utils/format';
import { StudyTimer, useTimer } from './StudyTimer';

/** In system fullscreen only things inside the player are visible, so messages move there. */
export function useTopLayer(): Element {
  const [host, setHost] = useState<Element>(() => document.fullscreenElement ?? document.body);
  useEffect(() => {
    const onChange = () => setHost(document.fullscreenElement ?? document.body);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);
  return host;
}

/** A soft chime of four notes, made by the browser. */
function chime(): void {
  try {
    const audio = new AudioContext();
    [523.25, 659.25, 783.99, 987.77].forEach((pitch, i) => {
      const at = audio.currentTime + 0.03 + i * 0.11;
      const tone = audio.createOscillator();
      const volume = audio.createGain();
      tone.type = 'triangle';
      tone.frequency.value = pitch;
      volume.gain.setValueAtTime(0.0001, at);
      volume.gain.exponentialRampToValueAtTime(0.09, at + 0.04);
      volume.gain.exponentialRampToValueAtTime(0.0001, at + 0.95);
      tone.connect(volume).connect(audio.destination);
      tone.start(at);
      tone.stop(at + 1);
    });
    window.setTimeout(() => void audio.close(), 2000);
  } catch {
    // No sound on this device: the message on the screen is enough
  }
}

const IDEAS: [string, string, React.ReactNode][] = [
  ['Rest your eyes', 'Look at something far away', <Coffee key="r" size={28} />],
  ['Eat and drink', 'Take some water or a snack', <GlassWater key="e" size={28} />],
  ['Take a walk', 'Move for 5 to 10 minutes', <Footprints key="w" size={28} />],
];

export const BreakMessage: React.FC<{ timer: StudyTimer; onPlay: () => void }> = ({ timer, onPlay }) => {
  const minutes = useTimer(timer, (t) => t.breakMinutes);
  const host = useTopLayer();
  return minutes === null ? null : createPortal(<BreakScreen minutes={minutes} timer={timer} onPlay={onPlay} />, host);
};

const BreakScreen: React.FC<{ minutes: number; timer: StudyTimer; onPlay: () => void }> = ({ minutes, timer, onPlay }) => {
  const [startedAt] = useState(() => Date.now());
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    chime();
    const clock = window.setInterval(() => setSeconds(Math.floor((Date.now() - startedAt) / 1000)), 1000);
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      timer.closeBreak();
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.clearInterval(clock);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [startedAt, timer]);

  return (
    <div className="break" role="dialog" aria-modal="true" aria-labelledby="break-title" data-testid="break-message">
      <div className="break-card">
        <h2 id="break-title">Take a break!</h2>
        <p>
          You studied for {minutes} {minutes === 1 ? 'minute' : 'minutes'}. The video is paused.
        </p>
        <ul>
          {IDEAS.map(([title, text, icon]) => (
            <li key={title}>
              {icon}
              <b>{title}</b>
              <span>{text}</span>
            </li>
          ))}
        </ul>
        <p className="num">
          Break: <b>{formatTime(seconds)}</b>
        </p>
        <div className="import-buttons">
          <button type="button" className="btn is-yellow" autoFocus onClick={timer.closeBreak}>
            Keep it paused
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => {
              timer.extend(15);
              onPlay();
            }}
          >
            15 more minutes
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => {
              timer.closeBreak();
              onPlay();
            }}
          >
            <Play size={16} fill="currentColor" /> Play the video
          </button>
        </div>
      </div>
    </div>
  );
};
