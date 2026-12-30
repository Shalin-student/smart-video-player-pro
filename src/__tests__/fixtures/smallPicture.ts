import { LOOK_HEIGHT, LOOK_WIDTH } from '../../player/adaptive/board';

/** A made-up face that belongs to nobody: soft light and dark spots (x, y, width, height, brightness). */
const FACE = [
  [0, -0.43, 0.34, 0.09, 26],
  [0.38, -0.3, 0.18, 0.04, -44],
  [0.28, -0.2, 0.13, 0.13, -59],
  [0, -0.12, 0.06, 0.13, 17],
  [0.4, -0.02, 0.13, 0.18, 25],
  [0.08, 0.22, 0.13, 0.04, -45],
  [0, 0.49, 0.17, 0.06, -68],
  [0, 0.31, 0.08, 0.19, 31],
  [0, 0.93, 0.25, 0.08, 20],
];

/** Draws small grey pictures like the ones that Smart Adaptive looks at. */
export class SmallPicture {
  readonly dots = new Uint8Array(LOOK_WIDTH * LOOK_HEIGHT);
  private seed: number;

  constructor(
    boardLevel: number,
    private readonly ink: number,
    seed = 1
  ) {
    this.seed = seed;
    for (let i = 0; i < this.dots.length; i++) this.dots[i] = boardLevel + this.noise();
  }

  private noise(): number {
    this.seed = (this.seed * 16807) % 2147483647;
    return Math.round((this.seed / 2147483647) * 6 - 3);
  }

  box(x: number, y: number, width: number, height: number, level: number): this {
    for (let row = Math.max(0, y); row < Math.min(LOOK_HEIGHT, y + height); row++)
      for (let column = Math.max(0, x); column < Math.min(LOOK_WIDTH, x + width); column++)
        this.dots[row * LOOK_WIDTH + column] = level + this.noise();
    return this;
  }

  /** `count` letters of thin lines, 24 in a line, starting with letter number `from`. */
  letters(count: number, from = 0): this {
    for (let i = from; i < from + count; i++) {
      const x = 24 + (i % 24) * 14;
      const y = 24 + Math.floor(i / 24) * 24;
      this.box(x, y, 2, 14, this.ink).box(x, y + ((i * 5) % 12), 9, 2, this.ink);
      if (i % 2) this.box(x + 8, y + 3, 2, 11, this.ink);
    }
    return this;
  }

  /** A head, 90 dots high. Seen from the front it has a face, from behind only hair. */
  teacher(x: number, y: number, front: boolean): this {
    this.box(x - 60, y + 40, 120, LOOK_HEIGHT, 90);
    for (let row = -48; row <= 48; row++)
      for (let column = -38; column <= 38; column++) {
        const [u, v] = [column / 36, row / 36];
        const inside = (u / 0.82) ** 2 + (v / 1.05) ** 2;
        if (inside > 1.35) continue;
        let level = 40 + 125 / (1 + Math.exp((inside - 1) * 9));
        for (const [cx, cy, sx, sy, light] of FACE)
          for (const side of cx > 0 ? [1, -1] : [1]) level += light * Math.exp(-(((u - side * cx) / sx) ** 2 + ((v - cy) / sy) ** 2) / 2);
        this.dots[(y + row) * LOOK_WIDTH + x + column] = front ? Math.max(0, Math.min(255, level)) : 45 + this.noise();
      }
    return this;
  }
}
