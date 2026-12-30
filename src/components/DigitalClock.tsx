import React, { useEffect, useState } from 'react';
import { Clock } from 'lucide-react';
import '../styles/clock.css';

const pad = (n: number) => String(n).padStart(2, '0');

/** The live clock. `hero` is the large one of the Home screen, `compact` the slim one above the video. */
export const DigitalClock: React.FC<{ variant: 'hero' | 'compact' }> = ({ variant }) => {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const hours = now.getHours();
  const time = `${pad(hours % 12 || 12)}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
  const half = hours >= 12 ? 'PM' : 'AM';
  if (variant === 'compact') {
    return (
      <div className="clock is-compact" title={now.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })}>
        <Clock size={18} strokeWidth={2.5} />
        <span className="clock-time">{time}</span>
        <span className="clock-half">{half}</span>
      </div>
    );
  }
  return (
    <div className="clock is-hero" aria-label="Live digital clock">
      <div className="clock-row">
        <span className="clock-time">{time}</span>
        <span className="clock-half">{half}</span>
      </div>
      <div className="clock-date">{now.toLocaleDateString(undefined, { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' })}</div>
    </div>
  );
};
