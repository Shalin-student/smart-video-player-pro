import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';

/** Some screens have to be loaded first, and until then they are not high enough. */
const LONGEST_MS = 1500;

/** The number of an entry in the history of the browser. */
function entryNow(): number {
  const { state } = window.history as { state: { place?: number } | null };
  if (typeof state?.place === 'number') return state.place;
  const place = Math.random();
  window.history.replaceState({ ...state, place }, '');
  return place;
}

/**
 * A new screen opens at its top, and Back goes to the place where the student was. The browser tries that by itself too, but often
 * before the screen is high enough again. Returns a function for the way to a new address.
 */
export function usePlaces(view: string): (hash: string) => void {
  const tops = useRef(new Map<number, number>());
  /** Where the screen has to be as soon as it is there. */
  const wanted = useRef<number | null>(null);

  useEffect(() => {
    let timer = 0;
    const letGo = () => {
      wanted.current = null;
    };
    const keep = () => {
      if (wanted.current === null) tops.current.set(entryNow(), window.scrollY);
    };
    const onBack = () => {
      wanted.current = tops.current.get(entryNow()) ?? null;
      window.clearTimeout(timer);
      timer = window.setTimeout(letGo, LONGEST_MS);
    };
    // Whoever scrolls himself knows better
    const own = ['wheel', 'touchmove', 'keydown', 'pointerdown'];
    window.addEventListener('scroll', keep, { passive: true });
    window.addEventListener('popstate', onBack);
    for (const name of own) window.addEventListener(name, letGo, { passive: true });
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('scroll', keep);
      window.removeEventListener('popstate', onBack);
      for (const name of own) window.removeEventListener(name, letGo);
    };
  }, []);

  useLayoutEffect(() => {
    const until = performance.now() + LONGEST_MS;
    let frame = 0;
    const go = () => {
      const top = wanted.current;
      if (top === null) return;
      window.scrollTo({ top, behavior: 'instant' });
      if (Math.abs(window.scrollY - top) < 2 || performance.now() > until) wanted.current = null;
      else frame = requestAnimationFrame(go);
    };
    go();
    return () => cancelAnimationFrame(frame);
  }, [view]);

  return useCallback((hash) => {
    tops.current.set(entryNow(), window.scrollY);
    // A new entry in the history, so that Back on a phone goes to the last screen
    window.history.pushState({ place: Math.random() }, '', hash);
    wanted.current = 0;
  }, []);
}
