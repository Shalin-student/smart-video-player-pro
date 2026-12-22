import React, { useEffect, useState } from 'react';
import { Clock } from 'lucide-react';

interface DigitalClockProps {
  variant: 'hero' | 'compact';
}

export const DigitalClock: React.FC<DigitalClockProps> = ({ variant }) => {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const hours24 = now.getHours();
  const ampm = hours24 >= 12 ? 'PM' : 'AM';
  const hours12 = hours24 % 12 || 12;
  const pad = (n: number) => String(n).padStart(2, '0');
  const fullTime = `${pad(hours12)}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;

  if (variant === 'compact') {
    return (
      <div
        className="sp-player-clock"
        title={now.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })}
      >
        <Clock size={18} strokeWidth={2.5} />
        <span className="sp-player-clock-time">{fullTime}</span>
        <span className="sp-player-clock-ampm">{ampm}</span>
      </div>
    );
  }

  const dateCaption = now.toLocaleDateString(undefined, {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  return (
    <div className="sp-hero-clock" aria-label="Live digital clock">
      <div className="sp-hero-clock-row">
        <span className="sp-hero-clock-uniform">{fullTime}</span>
        <span className="sp-hero-clock-ampm-uniform">{ampm}</span>
      </div>
      <div className="sp-hero-clock-caption">{dateCaption}</div>
    </div>
  );
};
