import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { MapPin, Route } from 'lucide-react';
import type { GameState } from '../../../game/types';
import { rankAt, RANKS } from '../../../game/ranks';
import { landsOf } from '../../../game/way';
import { useMedia } from '../../../player/Popover';
import '../../../styles/way.css';
import { LandScene } from './LandScene';

/** The highest rating whose place got its colours before the eyes of the student. */
const SEEN = 'svpp-way-seen';
const readSeen = (best: number): number => {
  try {
    const seen = Number(localStorage.getItem(SEEN) ?? NaN);
    if (Number.isFinite(seen)) return seen;
    localStorage.setItem(SEEN, String(best));
  } catch {
    // Without storage everything counts as seen
  }
  return best;
};

/** The way of a student: one road through seven lands, with every rank on a line of its own. */
export const Way: React.FC<{ game: GameState; isAtMyPlace?: boolean }> = ({ game, isAtMyPlace }) => {
  const { rating, best, history } = game;
  const lands = useMemo(() => landsOf(rating, best, history), [rating, best, history]);
  const now = useMemo(() => rankAt(rating), [rating]);
  const isStill = useMedia('(prefers-reduced-motion: reduce)');
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const element = box.current!;
    const measure = () => setWidth(Math.round(element.clientWidth));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const [seen] = useState(() => readSeen(best));
  const onSeen = useCallback((from: number) => {
    try {
      localStorage.setItem(SEEN, String(Math.max(from, Number(localStorage.getItem(SEEN)))));
    } catch {
      // It is shown once more next time
    }
  }, []);
  const reached = RANKS.filter(({ from }) => best >= from).length;
  const goToMe = useCallback(
    () => box.current?.querySelector('[aria-current="step"]')?.scrollIntoView({ block: 'center', behavior: isStill ? 'auto' : 'smooth' }),
    [isStill]
  );
  const isReady = width > 0;
  useEffect(() => {
    if (!isAtMyPlace || !isReady) return;
    const timer = window.setTimeout(goToMe, 250);
    return () => window.clearTimeout(timer);
  }, [isAtMyPlace, isReady, goToMe]);
  return (
    <section className="way" aria-label="The way of a student">
      <header className="way-head">
        <div>
          <h2 className="card-title">
            <Route size={20} /> The way of a student
          </h2>
          <p>
            One road through seven lands. Every rank you reach gives its place the colours. <b className="num">{reached}</b> of{' '}
            <b className="num">{RANKS.length}</b> have them.
          </p>
        </div>
        <button type="button" className="btn is-small is-yellow" data-testid="to-my-place" onClick={goToMe}>
          <MapPin size={15} /> My place
        </button>
      </header>
      <div className="lands" ref={box}>
        {isReady &&
          lands.map((land, i) => (
            <LandScene
              key={land.era}
              land={land}
              now={now}
              rating={rating}
              isPassed={lands[i + 1]?.isOpen ?? false}
              width={width}
              isStill={isStill}
              seen={seen}
              onSeen={onSeen}
            />
          ))}
      </div>
    </section>
  );
};
