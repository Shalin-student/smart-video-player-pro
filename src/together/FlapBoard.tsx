import React, { useEffect, useState } from 'react';

const SIGNS = 'ABCDEFGHJKMNPQRSTWXYZ23456789';
const STEP_MS = 55;

/** A board like in an old railway station: every letter turns until it is the right one. */
export const FlapBoard: React.FC<{ text: string }> = ({ text }) => {
  const [step, setStep] = useState(0);
  // The letter at place i stands still after so many steps
  const stopAt = (i: number) => 4 + i * 2;
  const last = stopAt(text.length);
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setStep(last);
      return;
    }
    setStep(0);
    const timer = window.setInterval(() => setStep((now) => (now >= last ? now : now + 1)), STEP_MS);
    const end = window.setTimeout(() => window.clearInterval(timer), (last + 2) * STEP_MS);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(end);
    };
  }, [text, last]);
  return (
    <p className="tg-flaps num" aria-label={`Code ${[...text].join(' ')}`} data-code={text} data-testid="room-code">
      {[...text].map((sign, i) =>
        sign === '-' ? (
          <i key={i} aria-hidden="true" />
        ) : (
          <span key={i} className={step < stopAt(i) ? 'is-turning' : ''} aria-hidden="true">
            {step < stopAt(i) ? SIGNS[(step * 7 + i * 11) % SIGNS.length] : sign}
          </span>
        )
      )}
    </p>
  );
};
