import React, { lazy, Suspense, useEffect, useRef, useState } from 'react';

const MakerCard = lazy(() => import('./MakerCard').then((m) => ({ default: m.MakerCard })));

/** Who made this, at the end of the home page. Nothing of it is loaded before somebody scrolls there. */
export const MakerSlot: React.FC = () => {
  const place = useRef<HTMLElement | null>(null);
  const [isNear, setIsNear] = useState(false);
  useEffect(() => {
    const watcher = new IntersectionObserver(([entry]) => entry.isIntersecting && setIsNear(true), { rootMargin: '500px' });
    watcher.observe(place.current!);
    return () => watcher.disconnect();
  }, []);
  return (
    <section ref={place} className="home-maker" aria-labelledby="home-maker">
      <h2 id="home-maker">One student was tired of pressing back.</h2>
      <div className="home-maker-place">
        {isNear && (
          <Suspense fallback={null}>
            <MakerCard />
          </Suspense>
        )}
      </div>
    </section>
  );
};
