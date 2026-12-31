import type { Part } from './findBoard';

/** The eight handles of the box, named like the points of a compass. */
export const GRIPS = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] as const;
export type Grip = (typeof GRIPS)[number];

export interface Spot {
  x: number;
  y: number;
}

const inside = (value: number) => Math.max(0, Math.min(1, value));

/** The box between two points of the picture. It never goes over the edge. */
export function boxBetween(from: Spot, to: Spot): Part {
  const [x1, x2] = [inside(Math.min(from.x, to.x)), inside(Math.max(from.x, to.x))];
  const [y1, y2] = [inside(Math.min(from.y, to.y)), inside(Math.max(from.y, to.y))];
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}

/** The whole box moves, and stops at the edges of the picture. */
export const moveBox = (box: Part, dx: number, dy: number): Part => ({
  ...box,
  x: Math.max(0, Math.min(1 - box.w, box.x + dx)),
  y: Math.max(0, Math.min(1 - box.h, box.y + dy)),
});

/** One handle is pulled. Pulled over the other side, the box turns around instead of vanishing. */
export function sizeBox(box: Part, grip: Grip, dx: number, dy: number): Part {
  const left = box.x + (grip.includes('w') ? dx : 0);
  const right = box.x + box.w + (grip.includes('e') ? dx : 0);
  const top = box.y + (grip.startsWith('n') ? dy : 0);
  const bottom = box.y + box.h + (grip.startsWith('s') ? dy : 0);
  return boxBetween({ x: left, y: top }, { x: right, y: bottom });
}
