import { describe, expect, it } from 'vitest';
import { reorderArray, snapToNearestCorner } from '../lib/miniPlayer';

describe('4-Corner Mini-Player & Playlist Drag-Reorder Utilities', () => {
  it('snaps coordinates to the exact nearest viewport quadrant', () => {
    expect(snapToNearestCorner(100, 100, 1440, 900)).toBe('top-left');
    expect(snapToNearestCorner(1200, 100, 1440, 900)).toBe('top-right');
    expect(snapToNearestCorner(100, 800, 1440, 900)).toBe('bottom-left');
    expect(snapToNearestCorner(1200, 800, 1440, 900)).toBe('bottom-right');
  });

  it('reorders playlist items immutably without losing elements', () => {
    const orig = ['A', 'B', 'C', 'D'];
    expect(reorderArray(orig, 0, 2)).toEqual(['B', 'C', 'A', 'D']);
    expect(reorderArray(orig, 3, 1)).toEqual(['A', 'D', 'B', 'C']);
    expect(orig).toEqual(['A', 'B', 'C', 'D']);
  });
});
