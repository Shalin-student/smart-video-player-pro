import { useLayoutEffect, useState } from 'react';

/**
 * How often a row of buttons gave something up (words, gaps, buttons that move into a menu) until everything in it had its place.
 * It is measured before the row is painted, because nobody knows how long a time or a word will be.
 * With a new `key` (the width of the row, what is in it) everything is tried again.
 */
export function useFolds(isCrowded: () => boolean, key: string, most: number): number {
  const [last, setLast] = useState({ key, folds: 0 });
  const folds = last.key === key ? last.folds : 0;
  useLayoutEffect(() => {
    if (folds < most && isCrowded()) setLast({ key, folds: folds + 1 });
  });
  return folds;
}

/** Where the content of a row has to end. */
export const endOf = (row: Element): number => row.getBoundingClientRect().right - parseFloat(getComputedStyle(row).paddingRight);
