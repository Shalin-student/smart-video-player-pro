import React from 'react';
import { Mountain } from 'lucide-react';
import { SwitchRow } from '../components/SwitchRow';
import { MONK_MINUTES, MonkMode, useMonk } from '../game/MonkMode';
import '../styles/monk.css';
import { formatTime } from '../utils/format';

/** Monk Mode in the menus of the player: on, off, and how long one session is. */
export const MonkSwitch: React.FC<{ monk: MonkMode; iron: number }> = ({ monk, iron }) => {
  const on = useMonk(monk, (m) => m.on);
  const minutes = useMonk(monk, (m) => m.minutes);
  return (
    <div className="monk">
      <SwitchRow
        testId="monk-switch"
        on={on}
        onChange={(wanted) => (wanted ? monk.start() : monk.stop())}
        label={
          <>
            <Mountain size={15} /> Monk Mode
          </>
        }
        note={
          <small>
            {on
              ? 'Stay with the lecture. A pause of more than 5 minutes, or another page, ends the session.'
              : `Pure focus without messages. Points count double${iron > 0 ? `. ${iron} in a row so far` : ''}`}
          </small>
        }
      />
      {on && (
        <div className="monk-session">
          <div className="segment" role="group" aria-label="Length of one session">
            {MONK_MINUTES.map((length) => (
              <button key={length} type="button" aria-pressed={minutes === length} onClick={() => minutes !== length && monk.start(length)}>
                {length} min
              </button>
            ))}
          </div>
          <MonkTime monk={monk} />
        </div>
      )}
    </div>
  );
};

/** Only this small text is drawn again while the time goes on. */
const MonkTime: React.FC<{ monk: MonkMode }> = ({ monk }) => {
  const done = useMonk(monk, (m) => formatTime(m.done));
  const minutes = useMonk(monk, (m) => m.minutes);
  return (
    <span className="num" data-testid="monk-time">
      {done}
      <span className="monk-of"> / {minutes}:00</span>
    </span>
  );
};

/** Beside the streak, above the video. Never on the picture itself. */
export const MonkChip: React.FC<{ monk: MonkMode }> = ({ monk }) => {
  const on = useMonk(monk, (m) => m.on);
  const part = useMonk(monk, (m) => Math.round((m.done / (m.minutes * 60)) * 100));
  if (!on) return null;
  return (
    <span className="chip is-mint monk-chip" title="Monk Mode" style={{ '--part': `${part}%` } as React.CSSProperties} data-testid="monk-chip">
      <Mountain size={15} /> <MonkTime monk={monk} />
    </span>
  );
};
