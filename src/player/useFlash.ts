import { useCallback, useEffect, useRef, useState } from 'react';

/** A value that is shown for a short time and then goes away by itself. */
export function useFlash<T>(ms: number): [T | null, (value: T | null) => void] {
  const [value, setValue] = useState<T | null>(null);
  const timer = useRef(0);
  const show = useCallback(
    (next: T | null) => {
      window.clearTimeout(timer.current);
      setValue(next);
      if (next !== null) timer.current = window.setTimeout(() => setValue(null), ms);
    },
    [ms]
  );
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return [value, show];
}
