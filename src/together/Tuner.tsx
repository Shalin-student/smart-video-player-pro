import React from 'react';
import { colorOf, initialOf } from './colors';
import type { Member } from './wire';

/** The scale ends here, in milliseconds. */
const END = 300;

/** Shows how exactly everybody is at the same second, like the needle of a guitar tuner. */
export const Tuner: React.FC<{ members: Member[] }> = ({ members }) => {
  const playing = members.filter(({ state }) => state === 'watching');
  if (playing.length < 2) return null;
  const far = Math.max(...playing.map(({ drift }) => Math.abs(drift)));
  return (
    <div className="tg-tuner">
      <div className="tg-scale" aria-hidden="true">
        {playing.map(({ id, name, color, drift }) => (
          <i key={id} style={{ left: `${50 + (Math.max(-END, Math.min(END, drift)) / END) * 46}%`, background: colorOf(color) }}>
            {initialOf(name)}
          </i>
        ))}
      </div>
      <p className="tg-tuner-text num">
        {far < 40
          ? 'All at the same picture'
          : `Not more than ${far < 1000 ? `${Math.ceil(far / 10) * 10} ms` : `${(far / 1000).toFixed(1)} s`} apart`}
      </p>
    </div>
  );
};
