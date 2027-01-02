import { useSyncExternalStore } from 'react';
import { isApp } from '../phone/bridge';

/** Is a CSS media query true right now? */
export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const list = window.matchMedia(query);
      list.addEventListener('change', onChange);
      return () => list.removeEventListener('change', onChange);
    },
    () => window.matchMedia(query).matches
  );
}

/** The student uses his fingers. Some phones claim to have a mouse, so the Android app does not ask them. */
export const hasFingers = (): boolean => isApp || window.matchMedia('(pointer: coarse)').matches;
