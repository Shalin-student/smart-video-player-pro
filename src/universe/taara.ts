import { rankAt } from '../game/ranks';

/*
 * Taara, the little star traveller.
 * Her drawing is the file "Taara.js" by Shalin, line for line. Only the types and the last function are new.
 */

export type Pose = 'sit' | 'hop' | 'run' | 'settle' | 'victory';
/** How long every pose takes: a hop, one step cycle of a run, sitting down, a jump for joy, and one breath in peace. */
export const SECONDS: Record<Pose, number> = { hop: 0.64, run: 0.46, settle: 0.56, victory: 1.46, sit: 3.6 };

export interface Stance {
  pose: Pose;
  /** Seconds in this pose. */
  time: number;
  /** Seconds for what never stops: breathing, blinking and the star on her helmet. */
  clock: number;
  /** 1: she looks to the right, -1: to the left. */
  facing: 1 | -1;
  /** She sits down after a jump, and not after a run. */
  isFromStanding?: boolean;
}

const { sin, cos, PI } = Math;
const TAU = PI * 2;
const mix = (a: number, b: number, p: number) => a + (b - a) * p;
const clamp = (p: number) => Math.max(0, Math.min(1, p));
const ease = (p: number) => clamp(p) ** 2 * (3 - 2 * clamp(p));
const unit = (v: number, lo: number, hi: number) => clamp((v - lo) / (hi - lo));
const ramp = (v: number, lo: number, hi: number) => ease(unit(v, lo, hi));
const mixv = (a: number[], b: number[], p: number) => a.map((v, i) => mix(v, b[i], p));

const ink = '#151326',
  ivory = '#fff9df',
  cream = '#fff4c4';
const gold = '#ffcf32',
  amber = '#ff9226',
  red = '#ff4956',
  ruby = '#b61e48';
const denim = '#5750dc',
  night = '#32288e',
  lilac = '#a096ff',
  mint = '#49e4ce',
  teal = '#13969e';
const shapes = new Map<string, Path2D>();

type Pen = ReturnType<typeof pen>;
type Body = ReturnType<typeof bodyOf>;

function pen(c: CanvasRenderingContext2D) {
  c.lineJoin = 'round';
  c.lineCap = 'round';
  function paint(path: Path2D, fill?: string | null, sw = 0, line = ink): Path2D {
    if (fill) {
      c.fillStyle = fill;
      c.fill(path);
    }
    if (sw > 0) {
      c.lineWidth = sw;
      c.strokeStyle = line;
      c.stroke(path);
    }
    return path;
  }
  function path(d: string, fill?: string | null, sw?: number, col?: string): Path2D {
    let p = shapes.get(d);
    if (!p) {
      p = new Path2D(d);
      shapes.set(d, p);
    }
    return paint(p, fill, sw, col);
  }
  function oval(x: number, y: number, w: number, h: number, col: string, sw?: number, line?: string): Path2D {
    const p = new Path2D();
    p.ellipse(x, y, w, h, 0, 0, TAU);
    return paint(p, col, sw, line);
  }
  function ring(x: number, y: number, r: number, col: string, sw?: number, line?: string): Path2D {
    return oval(x, y, r, r, col, sw, line);
  }
  function line(x: number, y: number, u: number, v: number, w: number, col: string): void {
    const p = new Path2D();
    p.moveTo(x, y);
    p.lineTo(u, v);
    paint(p, null, w, col);
  }
  function curve(x: number, y: number, u: number, v: number, a: number, b: number, w: number, col: string): void {
    const p = new Path2D();
    p.moveTo(x, y);
    p.quadraticCurveTo(u, v, a, b);
    paint(p, null, w, col);
  }
  function star(x: number, y: number, r: number, rot = 0, col = gold, sw = 2.6, bend = 0.13): Path2D {
    const a: number[][] = [],
      p = new Path2D();
    for (let n = 0; n < 10; n++) {
      const t = rot - PI / 2 + (n * PI) / 5,
        z = n % 2 ? r * 0.58 : r;
      a.push([x + cos(t) * z, y + sin(t) * z]);
    }
    for (let n = 0; n < 10; n++) {
      const j = a[n],
        b = a[(n + 9) % 10],
        f = a[(n + 1) % 10];
      const l = mixv(j, b, bend),
        h = mixv(j, f, bend);
      if (n === 0) p.moveTo(l[0], l[1]);
      else p.lineTo(l[0], l[1]);
      p.quadraticCurveTo(j[0], j[1], h[0], h[1]);
    }
    p.closePath();
    return paint(p, col, sw);
  }
  function at(x: number, y: number, r = 0, sx = 1, sy = sx): void {
    c.save();
    c.translate(x, y);
    if (r) c.rotate(r);
    if (sx !== 1 || sy !== 1) c.scale(sx, sy);
  }
  return { paint, path, oval, ring, line, curve, star, at, back: () => c.restore() };
}
function head(g: Pen, s: Body): void {
  const { path: p, ring: R, oval: O, curve: Q, line: L, star, at, back } = g;
  at(s.headX, -70 + s.bob, s.tilt, 1 + s.squish, 1 - s.squish);
  // A sprung star antenna, with a little delay as the head bobs.
  let dx = -40 + sin(s.t * 3.49) * 2.5 - 9 * s.run + sin(s.wave - 1.6) * 3.8 * s.run + s.spring;
  let dy = -62 + cos(s.t * 3.49) * 1.6 + 4 * s.run + 2.2 * s.run * sin(s.wave * 2 - 1);
  Q(-25, -35, -26, -52, dx, dy, 5.2, ink);
  Q(-25, -36, -26, -52, dx, dy, 1.75, ivory);
  at(dx, dy, -0.18 + 0.16 * sin(s.t * 3.49) + 0.2 * s.run * sin(s.wave));
  star(0, 0, 12.5, 0, amber, 3.25);
  star(-0.3, -1.1, 10.6, 0, '#ffe35b', 0);
  L(-4, -2, -1, -2.6, 2.4, ivory);
  back();
  p('M-35 -34 L-33 -42 Q-31 -47 -24 -45 L-19 -41 L-19 -36Z', mint, 3.3);
  // Helmet shell and light.
  p('M-51 -4 C-51 -32 -31 -48 -4 -48 C26 -49 46 -34 49 -8 Q53 11 42 24 C31 38 11 40 -7 38 C-35 37 -52 22 -51 -4 Z', gold, 4.8);
  p('M-48 -8 C-46 14 -34 20 -17 27 Q-10 34 12 36 Q-50 42 -48 -8Z', amber);
  p('M-40 -24 C-30 -40 -11 -44 4 -42 Q11 -42 15 -39 C-7 -40 -23 -34 -31 -25 Q-36 -18 -40 -24Z', ivory);
  O(-42, -16, 2.2, 3, ivory);
  p('M23 -38 Q36 -33 41 -22 Q36 -25 31 -26 Q29 -33 23 -38Z', amber);
  p('M-38 1 C-33 -22 -13 -30 10 -29 C34 -28 49 -19 50 2 C52 25 37 37 12 37 Q-26 39 -38 14Z', amber, 3.6);
  // Hair and face framed by the orange gasket.
  p('M-34 4 C-33 -14 -16 -24 7 -24 C31 -25 46 -16 46 3 Q48 32 14 33 Q-29 36 -34 4Z', ink, 2.6);
  p('M-23 4 Q-24 -9 -14 -14 Q10 -18 31 -15 Q44 -12 46 4 C49 25 34 32 13 32 Q-15 33 -22 19 Q-30 21 -33 13 Q-34 4 -23 4 Z', '#e8834d', 3.4);
  p('M-19 7 Q-15 -11 -9 -12 Q28 -20 39 -9 Q45 -4 44 6 Q46 24 26 29 Q3 33 -11 24 Q-20 20 -19 7 Z', '#ffb575');
  p(
    'M-21 11 Q-24 1 -32 6 Q-38 -3 -22 -15 Q-3 -28 25 -21 Q38 -19 44 -6 Q35 -6 30 -12 Q25 -4 11 -4 Q15 -7 15 -11 Q9 -2 -7 -1 Q-3 -4 -3 -10 Q-8 -2 -17 1 L-18 10 Q-19 13 -21 11Z',
    ink,
    1.7
  );
  p('M-20 -9 Q-13 -19 1 -18 Q-2 -16 -4 -13 Q-12 -14 -20 -9Z M3 -18 Q10 -21 18 -18 Q12 -18 7 -15 Q3 -15 3 -18Z', '#4a354b');
  Q(-27, 11, -25, 8, -23, 13, 2.7, '#ab4739');
  // Rosy cheeks and freckles.
  O(-11, 16, 7.1, 3.85, '#fa755d');
  O(38, 15.8, 5.4, 3.65, '#fa755d');
  R(-13, 15.7, 0.9, cream);
  R(-9.7, 15, 0.84, cream);
  R(37, 15, 0.9, cream);
  R(40, 15.9, 0.74, cream);
  const b = s.blink;
  for (const [x, y, a] of [
    [-4.2, 8.1, 1],
    [32.1, 7.3, 0.92],
  ]) {
    at(x, y, 0, a, 1);
    if (s.joy > 0.45) {
      Q(-4.7, 1.4, 0, -5.6, 4.6, 1.4, 3.35, ink);
    } else if (b >= 0.87) {
      Q(-4.3, 1.1, -0.6, 3.6, 4.4, 1.0, 2.5, ink);
    } else {
      at(s.look, 0, 0, 1, Math.max(0.14, 1 - b));
      O(0, 0, 4.55, 6.65, ink);
      O(0.6, 3.6, 2.5, 1.45, '#814366');
      R(-1.05, -2.38, 1.62, '#fff');
      R(1.85, 1.7, 0.78, ivory);
      back();
    }
    back();
  }
  Q(-9, -1.7 - s.joy, -6, -4.2 - s.joy, -2, -3.6 - s.joy, 2.4, ink);
  Q(29, -3.3 - s.joy, 32, -4.4 - s.joy, 35, -2.2 - s.joy, 2.2, ink);
  L(14.1, 13.1, 15.3, 13.5, 1.9, '#db7241');
  at(14.7, 18, -0.035);
  if (s.smile > 0.1) {
    at(0, 0, 0, 0.8 + 0.2 * s.smile, 0.42 + 0.58 * s.smile);
    p('M-6 -1 Q0 .5 6 -1 C5 9 -5 9 -6 -1Z', ink, 1.85);
    p('M-3.5 3.3 Q0 1.3 3.5 3.2 Q0 7.7 -3.5 3.3Z', '#ff6c74');
    back();
  } else Q(-4.8, 0, -0.2, 5.1, 5, -0.4, 2.55, ink);
  back();
  // Turquoise comms earpiece.
  at(-40, 6, -0.14);
  O(0.5, 0, 15.3, 16.8, teal, 3.9);
  O(-1.4, -1.4, 12.2, 13.6, mint, 2.15);
  p('M-10 -4 Q-8 -12 -.2 -12', null, 2.6, ivory);
  p('M-1 -9 Q.2 -3.1 5.7 -1.5 Q.5 .1 -1 6.6 Q-3 .1 -8 -1.5 Q-3 -3 -1 -9 Z', ivory, 1.85);
  back();
  if (s.stars > 0) {
    at(19, -35, 0.4);
    star(0, 0, 6.8, 0, ivory, 1.7);
    if (s.stars > 1) {
      star(-11, 0, 4.5, 0, mint, 1.4);
      star(11, 0, 4.5, 0, mint, 1.4);
    }
    back();
  }
  back();
}
// A short fluttering scarf. In a sprint the free end stretches out behind Taara.
function scarf(g: Pen, s: Body): void {
  const { paint, at, back } = g;
  const r = s.run,
    t = s.t * 3.4906585,
    a = s.wave;
  function tail(len: number, y: number, width: number, short: boolean) {
    const endX = -len,
      endY = y + cos(t) * 3 + r * 6 * cos(a - 1.4);
    const q = sin(t) * 4 + r * 5.3 * sin(a - 0.1);
    const z = -6 + 3 * sin(t + 0.9) + r * 4.1 * sin(a + 1.1);
    const p = new Path2D();
    p.moveTo(0, -5);
    p.bezierCurveTo(-len * 0.35, z - 8, -len * 0.66, endY - 6 + q, endX, endY - width * 0.55);
    p.lineTo(endX + 7, endY + 1);
    p.lineTo(endX - 1, endY + width * 0.55);
    p.bezierCurveTo(-len * 0.69, endY + 7 + q, -len * 0.39, z + 10, 0, 6);
    p.closePath();
    paint(p, short ? ruby : red, 3.6);
    if (!short) {
      g.line(endX + 13, endY + q * 0.41 - 4.6, endX + 11, endY + q * 0.41 + 4.5, 3.6, '#ffdd92');
      const b = new Path2D();
      b.moveTo(-6, -1);
      b.bezierCurveTo(-len * 0.4, z - 5, -len * 0.6, endY - 2 + q, endX + 17, endY + q * 0.47 - 4);
      paint(b, null, 2.4, '#ff8972');
    }
  }
  at(-15, -32, -0.11 * r);
  tail(39 + 12 * r, 21 - r * 16 - 6 * s.air, 11, true);
  tail(54 + 17 * r, 6 - 14 * r - 5 * s.air, 16, false);
  back();
}
function pack(g: Pen, s: Body): void {
  const { path: p, line: L, at, back } = g;
  at(-23, -17 + 0.85 * sin(s.wave * 2 + 2) * s.run, -0.14 - s.run * 0.05);
  p('M-12 -17 Q-11 -23 -4 -23 L6 -23 Q13 -23 13 -15 L14 9 Q13 17 7 17 L-7 17 Q-15 17 -15 10Z', teal, 4);
  p('M-12 -13 L5 -12 L4 10 L-12 10Z', mint);
  p('M-15 -14 Q-16 -19 -11 -21 Q-3 -24 5 -20 L8 -10 Q0 -5 -13 -7Z', mint, 3.3);
  L(-10, -17, -4, -18, 2.5, ivory);
  p('M-9 -9 L-3 -9 L-3 -2 Q-6 .4 -9 -2Z', gold, 2);
  back();
}
function jacket(g: Pen): void {
  const { path: p, line: L, ring: R } = g;
  p('M-16 -31 Q0 -38 15 -32 Q21 -27 20 -5 Q20 6 10 6 L-11 6 Q-23 4 -20 -11 Q-21 -26 -16 -31 Z', denim, 4.1);
  p('M-12 -26 L-3 -28 L-7 -10 L-6 1 L-17 0 Q-16 -17 -12 -26Z', night);
  p('M-8 -25 Q7 -30 16 -26 L17 -14 Q8 -10 -5 -11 Z', lilac);
  L(11, -26, 11, -6, 2.4, ink);
  p('M-18 -9 Q1 -4 19 -9 L19 -2 Q4 2 -18 -2 Z', night, 2.5);
  p('M3 -8 L12 -8 L12 -.5 L3 -.5Z', gold, 2);
  p('M-15 -29 Q-12 -18 8 -9', null, 5.1, ink);
  L(-11, -22, 2, -14, 2, teal);
  // Loosely folded neckerchief and round fastening.
  p('M-21 -36 Q0 -32 20 -36 Q26 -32 22 -26 Q20 -22 12 -18 L4 -23 Q-9 -22 -19 -26 Q-27 -31 -21 -36Z', red, 3.5);
  p('M-18 -32 Q-3 -28 8 -29 Q2 -26 -6 -27 Q-15 -28 -18 -32Z', ruby);
  R(-17, -30, 5, red, 2.6);
}
function boot(g: Pen, x: number, y: number, angle: number, far: boolean): void {
  const { path: p, line: L, at, back } = g;
  at(x, y, angle, far ? 0.92 : 1, far ? 0.95 : 1);
  p('M-8 -6 Q-9 -10 -4 -10 L5 -10 Q9 -10 10 -5 L14 -4 Q20 -3 20 4 Q20 10 14 10 L-5 10 Q-11 10 -10 2Z', far ? '#cbc0ed' : ivory, 3.7);
  p('M-9 2 Q-3 4 4 1 Q5 -1 8 -4 L12 -4 Q6 7 -8 6Z', far ? ruby : red);
  p('M-9 5 Q5 6 19 4 Q21 10 14 10 L-5 10 Q-10 10 -9 5Z', far ? '#c23554' : red, 2.55);
  L(-5, -6, 4, -6, 2.6, far ? teal : mint);
  back();
}
function limb(g: Pen, x: number, y: number, kx: number, ky: number, ax: number, ay: number, w: number, col: string, light: string | null): void {
  const p = new Path2D();
  p.moveTo(x, y);
  p.lineTo(kx, ky);
  p.lineTo(ax, ay);
  g.paint(p, null, w + 6.9, ink);
  g.paint(p, null, w, col);
  if (light) g.line(x - 1, y - 3, kx - 1, ky - 3, 3.1, light);
}
function leg(g: Pen, coords: number[], far: boolean): void {
  const [kx, ky, x, y, a] = coords;
  limb(g, far ? 7 : -6, -2, kx, ky, x, y, far ? 12 : 13.4, far ? night : denim, far ? null : '#8275f8');
  boot(g, x, y, a, far);
}
function arm(g: Pen, pose: number[], far: boolean): void {
  const [kx, ky, x, y] = pose;
  const { path: p, at, back } = g;
  const theta = Math.atan2(y - ky, x - kx) - PI / 2;
  limb(g, far ? 13 : -14, -25, kx, ky, x, y, 13.1, far ? night : denim, far ? null : '#9286ff');
  at(x, y, theta, far ? 0.91 : 1, far ? 0.91 : 1);
  p('M-7 -11 Q0 -9 7 -11 L8 -6 Q-1 -3 -8 -6Z', far ? teal : mint, 2.4);
  p('M-8 -4 Q-4 -7 4 -6 Q10 -9 10 -3 Q11 0 8 2 Q7 9 0 9 Q-9 9 -9 2Z', far ? '#dfd3ed' : ivory, 3.4);
  p('M-7 -1 Q-3 5 4 5 Q0 9 -5 6 Q-8 4 -7 -1Z', '#bcb3da');
  back();
}
// Sample a closed movement cycle. Times are fractions of one complete stride.
function track(keys: number[][], p: number): number[] {
  p = ((p % 1) + 1) % 1;
  for (let j = 0; j < keys.length - 1; j++) {
    const a = keys[j],
      b = keys[j + 1];
    if (p > b[0]) continue;
    let prev = keys[j === 0 ? keys.length - 2 : j - 1],
      next = keys[j === keys.length - 2 ? 1 : j + 2];
    let u = (p - a[0]) / (b[0] - a[0]),
      u2 = u * u,
      u3 = u2 * u;
    return a.slice(1).map((v, k) => {
      let i = k + 1;
      return v + (b[i] - v) * (3 * u2 - 2 * u3) + (b[i] - prev[i]) * 0.5 * (u3 - 2 * u2 + u) + (next[i] - v) * 0.5 * (u3 - u2);
    });
  }
  return keys[0].slice(1);
}
const steps: number[][] = [
  // time, knee x/y, ankle x/y, shoe tilt
  [0, 11, 8, 12, 22, -0.1],
  [0.135, 9, 7, -1, 17.3, 0],
  [0.27, -6, 9, -16, 18, 0.29],
  [0.38, -13, 10, -30, 10, 0.94],
  [0.49, -8, 9, -27, 0, 1.24],
  [0.61, -1, 9, -19, -3, 1.18],
  [0.74, 13, 3, -4, 6, 0.86],
  [0.86, 17, 0, 12, 13, 0.27],
  [0.94, 15, 3, 18, 18, -0.1],
  [1, 11, 8, 12, 22, -0.1],
];
const sweep: number[][] = [
  [0, -25, -14, -20, -3],
  [0.13, -22, -11, -10, -4],
  [0.26, -11, -9, 3, -14],
  [0.39, -4, -13, 12, -24],
  [0.5, -3, -12, 13, -18],
  [0.63, -9, -9, 6, -11],
  [0.76, -23, -11, -14, -2],
  [0.89, -29, -18, -31, -5],
  [1, -25, -14, -20, -3],
];
function bodyOf(mode: Pose, t: number, phase: number, stars: number, fromStanding: boolean) {
  const u = clamp(t / SECONDS[mode]),
    stillAngle = (phase * TAU) / SECONDS.sit,
    breath = cos(stillAngle * 2 + 0.65),
    dangle = sin(stillAngle * 3);
  const unfold = ramp(u, 0.18, 0.44);
  let sit = mode === 'sit' ? 1 : 0,
    run = mode === 'run' ? 1 : 0,
    air = 0,
    up = 0,
    dip = 0,
    joy = 0,
    smile = 0,
    spring = 0;
  let stride = t / SECONDS.run;
  if (mode === 'hop') {
    const h = unit(u, 0.28, 1);
    sit = 1 - unfold;
    up = 32 * 4 * h * (1 - h);
    air = sin(PI * unit(u, 0.22, 1));
    dip = 5.5 * sin(PI * unit(u, 0, 0.31));
    run = ramp(u, 0.64, 1);
    joy = sin(PI * unit(u, 0.2, 0.95));
    smile = joy;
    spring = 7 * sin(u * TAU * 1.5);
    stride = (t - SECONDS.hop) / SECONDS.run;
  }
  if (mode === 'settle') {
    sit = ramp(u, 0.12, 0.69);
    run = fromStanding ? 0 : 1 - ramp(u, 0, 0.43);
    dip = 3 * sin(PI * unit(u, 0, 0.3)) + 4 * sin(PI * unit(u, 0.51, 0.85));
    joy = sin(PI * unit(u, 0.26, 0.99));
    smile = joy * 0.76;
    spring = -5 * sin(u * TAU * 2) * (1 - u);
  }
  if (mode === 'victory') {
    run = 1 - ramp(u, 0, 0.115);
    let h = unit(u, 0.13, 0.49),
      h2 = unit(u, 0.55, 0.8);
    up = 4 * (37 * h * (1 - h) + 14 * h2 * (1 - h2));
    dip = 6 * sin(PI * unit(u, 0.01, 0.17)) + 6 * sin(PI * unit(u, 0.46, 0.57)) + 4 * sin(PI * unit(u, 0.8, 0.9));
    air = ramp(u, 0.11, 0.22) * (1 - ramp(u, 0.71, 0.89));
    joy = ramp(u, 0.1, 0.22) * (1 - ramp(u, 0.75, 0.95));
    smile = joy;
    spring = sin(u * TAU * 3) * 7 * (1 - u);
  }
  const w = stride * TAU,
    ground = sin(w * 2 - 0.1);
  const height = mix(mix(35, 34.4 - 5.3 * ground, run), 7.4, sit) + up - dip;
  const lean = -0.057 * sit + 0.23 * run + 0.012 * breath * sit + 0.028 * sin(2 * w - 0.3) * run + 0.02 * dip;
  const limbs = { armF: [] as number[], armB: [] as number[], legF: [] as number[], legB: [] as number[] };
  for (const far of [false, true]) {
    const sa = far ? [24, -18, 27, -9] : [-22, -13, -20, -1];
    const sl = far ? [22, -10, 36, 6 - 2.1 * dangle, 0.22 - 0.1 * dangle] : [9, -7, 16, 10 + 2.4 * dangle, 0.28 + 0.13 * dangle];
    const relax = far ? [21, -11, 21, 0] : [-20, -11, -17, 1];
    const rest = far ? [11, 10, 9, 23, 0] : [-10, 10, -11, 23, 0];
    let ra = track(sweep, stride + (far ? 0.5 : 0)),
      rl = track(steps, stride + (far ? 0.5 : 0));
    if (far) {
      ra[0] += 27;
      ra[2] += 27;
      rl[0] += 3;
      rl[2] += 3;
    }
    const openArms = mode === 'victory' ? (far ? [29, -26, 46, -36] : [-30, -26, -47, -36]) : far ? [27, -20, 39, -29] : [-27, -18, -39, -20];
    const jumpFeet = far ? [18, 3, 23, 17, -0.18] : [-14, 8, -26, 8, 0.79];
    limbs[far ? 'armB' : 'armF'] = mixv(mixv(mixv(relax, sa, sit), openArms, air), ra, run);
    limbs[far ? 'legB' : 'legF'] = mixv(mixv(mixv(rest, sl, sit), jumpFeet, air), rl, run);
  }
  const blink = Math.max(0, 1 - Math.abs(((phase + 0.045) % 3.6) - 0.69) * 14, 1 - Math.abs(((phase + 0.045) % 3.6) - 2.67) * 15);
  return {
    ...limbs,
    hip: height,
    lean,
    headX: 1.7 + run * 1.5,
    tilt: -0.038 - 0.07 * air + 0.043 * sin(stillAngle) * sit - 0.09 * run + 0.025 * sin(w) * run,
    bob: 0.98 * breath * sit + 0.9 * run * sin(2 * w - 1.3) + 0.23 * dip,
    squish: 0.003 * sit * breath + 0.0065 * dip,
    smile: Math.max(smile, 0.51 * run),
    blink: Math.min(1, blink * 1.44) * (1 - joy),
    joy,
    look: 0.8 * run + 0.72 * sit * sin(stillAngle),
    wave: w,
    run,
    air,
    sit,
    spring,
    stars,
    t: phase,
  };
}

/** Her helmet gets stars, and in the last era she shines: 1 from Chanakya on, 2 from Dhurandhar on, 3 from ANANTA on. */
export const flairOf = (rating: number | null): 0 | 1 | 2 | 3 => Math.max(0, rankAt(rating ?? 0).era - 3) as 0 | 1 | 2 | 3;

/** Draws her with her seat, or with the way under her boots, at this point. `size` is her height with the star on her helmet. */
export function drawTaara(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, stance: Stance, flair: number): void {
  const { pose, time, clock, facing, isFromStanding = false } = stance;
  const s = bodyOf(pose, Math.max(0, time), clock, Math.min(2, flair), isFromStanding);
  const k = size / 177;
  ctx.save();
  if (flair > 2) {
    const middle = y - (s.hip + 40) * k;
    // Not wider than the picture that `Walker` has for her
    const light = ctx.createRadialGradient(x, middle, size * 0.08, x, middle, size * 0.61);
    light.addColorStop(0, 'rgba(255,233,138,0.95)');
    light.addColorStop(1, 'rgba(255,233,138,0)');
    ctx.globalAlpha = 0.72 + 0.14 * sin(clock * 2.6);
    ctx.fillStyle = light;
    ctx.fillRect(x - size, middle - size, size * 2, size * 2);
    ctx.globalAlpha = 1;
  }
  const g = pen(ctx);
  g.at(x, y - s.hip * k, 0, facing * k, k);
  g.at(0, 0, s.lean);
  scarf(g, s);
  pack(g, s);
  arm(g, s.armB, true);
  g.back();
  leg(g, s.legB, true);
  g.at(0, 0, s.lean);
  jacket(g);
  g.back();
  leg(g, s.legF, false);
  g.at(0, 0, s.lean);
  arm(g, s.armF, false);
  head(g, s);
  g.back();
  g.back();
  ctx.restore();
}
