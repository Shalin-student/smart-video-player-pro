import React, { useRef, useState } from 'react';
import { SwitchRow } from '../components/SwitchRow';
import { ask, tell } from './bridge';
import { readWishes, saveWishes } from './start';

const EVENING = '19:00';

/** Android reminds the student once a day, but only when his goal is not reached yet. */
export const DailyReminder: React.FC<{ onNotify: (text: string, tone?: 'success' | 'info') => void }> = ({ onNotify }) => {
  const [time, setTime] = useState(() => readWishes().remind);
  const isNew = useRef(false);
  const change = (next: string) => {
    setTime(next);
    saveWishes({ remind: next });
  };
  const toggle = async (on: boolean) => {
    if (!on) return change('');
    if (await ask<boolean>('askToNotify')) {
      isNew.current = true;
      return change(EVENING);
    }
    onNotify('Allow notifications for this app first.', 'info');
    tell('settings');
  };
  return (
    <div className="phone-reminder">
      <SwitchRow
        label="Remind me every day"
        note={<small>Only when your goal is not reached yet</small>}
        on={time !== ''}
        onChange={(on) => void toggle(on)}
      />
      {time && (
        <input
          // It appears below the switch, and there the window may end
          ref={(el) => void (isNew.current && el?.scrollIntoView({ block: 'nearest' }))}
          className="field"
          type="time"
          aria-label="Time of the reminder"
          value={time}
          onChange={(event) => event.target.value && change(event.target.value)}
        />
      )}
    </div>
  );
};
