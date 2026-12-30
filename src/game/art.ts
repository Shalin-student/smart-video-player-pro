import { bossLook } from './boss';
import type { Medal, MedalSign } from './medals';
import { rankAt, RANKS } from './ranks';

/** A small drawing made of paths. The page shows it as SVG, and the posters paint the same paths on a canvas. */
export interface Shape {
  d: string;
  fill?: string;
  line?: string;
  width?: number;
}
export interface Drawing {
  width: number;
  height: number;
  shapes: Shape[];
}

const INK = '#0a0a0a';
const WHITE = '#ffffff';
const r1 = (n: number) => Math.round(n * 10) / 10;

export const circle = (x: number, y: number, r: number) =>
  `M${r1(x - r)} ${r1(y)}a${r1(r)} ${r1(r)} 0 1 0 ${r1(2 * r)} 0a${r1(r)} ${r1(r)} 0 1 0 ${r1(-2 * r)} 0z`;
/** A star with any number of points. `inner` is how deep the cuts go. */
export function star(x: number, y: number, r: number, points = 5, inner = 0.45, turn = 0): string {
  const at = Array.from({ length: points * 2 }, (_, i) => {
    const angle = (Math.PI * i) / points - Math.PI / 2 + turn;
    const size = i % 2 === 0 ? r : r * inner;
    return `${r1(x + size * Math.cos(angle))} ${r1(y + size * Math.sin(angle))}`;
  });
  return `M${at.join('L')}z`;
}
const chevron = (y: number, w = 26, h = 13, thick = 11) =>
  `M${60 - w} ${y + h}L60 ${y}L${60 + w} ${y + h}V${y + h + thick}L60 ${y + thick}L${60 - w} ${y + h + thick}z`;
const crown = (x: number, y: number, w: number, h: number) =>
  `M${x - w} ${y + h}L${x - w * 1.12} ${y + h * 0.12}L${x - w * 0.5} ${y + h * 0.52}L${x} ${y - h * 0.18}L${x + w * 0.5} ${y + h * 0.52}L${x + w * 1.12} ${y + h * 0.12}L${x + w} ${y + h}z`;
/** One wing of three feathers on the left, or the same on the right. */
function wing(side: 1 | -1, size: number): string {
  const x = (n: number) => r1(60 + side * n);
  const feather = (y: number, long: number) =>
    `M${x(42)} ${y}C${x(52)} ${y - 12} ${x(46 + long * 0.7)} ${y - 18} ${x(48 + long)} ${y - 20}C${x(47 + long)} ${y - 2} ${x(52)} ${y + 12} ${x(42)} ${y + 12}z`;
  return [feather(44, 30 * size), feather(60, 24 * size), feather(76, 17 * size)].join('');
}

/** The sign of a rank. It grows from one stripe to a crown with wings. */
export function emblemOf(rating: number): Drawing {
  const { color, star: stars } = rankAt(rating);
  const level = RANKS.findIndex((rank) => rank.color === color);
  const wings: Shape[] =
    level >= 5
      ? ([-1, 1] as const).map((side) => ({ d: wing(side, level === 5 ? 0.7 : level === 6 ? 1 : 1.25), fill: WHITE, line: INK, width: 4.5 }))
      : [];
  const stripes: Shape[] = (level < 3 ? [[62], [52, 72], [42, 60, 78]][level] : []).map((y) => ({
    d: chevron(y),
    fill: WHITE,
    line: INK,
    width: 4.5,
  }));
  const marks: Shape[] =
    level < 3
      ? stripes
      : [
          { d: star(60, level >= 6 ? 74 : 64, level >= 6 ? 24 : 27), fill: level === 7 ? '#ffe033' : WHITE, line: INK, width: 4.5 },
          ...(level === 4 ? [{ d: chevron(90, 20, 9, 8), fill: WHITE, line: INK, width: 4 }] : []),
        ];
  const tops: Shape[] = level >= 6 ? [{ d: crown(60, 12, 24, 24), fill: '#ffd60a', line: INK, width: 5 }] : [];
  const extra: Shape[] =
    stars > 0
      ? Array.from({ length: Math.min(3, stars) }, (_, i) => ({
          d: star(60 + (i - (Math.min(3, stars) - 1) / 2) * 20, 112, 8),
          fill: '#ffe033',
          line: INK,
          width: 2.5,
        }))
      : [];
  return {
    width: 176,
    height: 146,
    shapes: [
      ...wings,
      { d: 'M60 26L108 38V74C108 104 88 122 60 134C32 122 12 104 12 74V38z', fill: color, line: INK, width: 6 },
      { d: 'M60 40L95 49V75C95 96 81 109 60 119C39 109 25 96 25 75V49z', fill: 'rgba(255,255,255,0.32)' },
      ...marks,
      ...extra,
      ...tops,
    ].map((shape) => shift(shape, 28, 4)),
  };
}

/** Moves a path. All numbers in our paths are pairs, except after H, V and A, so this only touches what it knows. */
function shift(shape: Shape, dx: number, dy: number): Shape {
  let i = 0;
  let mode = '';
  const d = shape.d.replace(/([A-Za-z])|(-?\d+(?:\.\d+)?)/g, (_, letter: string | undefined, number: string | undefined) => {
    if (letter) {
      mode = letter;
      i = 0;
      return letter;
    }
    const n = Number(number);
    // Small letters are distances, they stay as they are
    if (mode === mode.toLowerCase()) return `${n} `;
    if (mode === 'V') return `${r1(n + dy)} `;
    if (mode === 'H') return `${r1(n + dx)} `;
    const moved = i % 2 === 0 ? n + dx : n + dy;
    i += 1;
    return `${r1(moved)} `;
  });
  return { ...shape, d };
}

/* ---------- Boss of the week ---------- */

const SKINS = ['#fb7185', '#a78bfa', '#4ade80', '#fb923c', '#38bdf8'];
const BODIES = [
  // blob, box, ghost, spikes
  'M100 34C150 34 172 74 170 112C168 150 140 164 100 164C60 164 32 150 30 112C28 74 50 34 100 34z',
  'M44 44L156 36L168 150L36 158z',
  'M100 30C146 30 166 62 166 104V164L144 146L122 164L100 146L78 164L56 146L34 164V104C34 62 54 30 100 30z',
  'M100 28L118 46L142 34L148 60L174 66L162 90L180 112L156 122L158 150L130 146L100 166L70 146L42 150L44 122L20 112L38 90L26 66L52 60L58 34L82 46z',
];
export type BossMood = 'fine' | 'hurt' | 'beaten';

/** The monster of a week. It gets plasters when it is weak, and closes its eyes when it is beaten. */
export function bossArt(monday: string, mood: BossMood): Drawing {
  const { eyes, horns, teeth, body, hue } = bossLook(monday);
  const skin = SKINS[hue];
  const shapes: Shape[] = [];
  const horn = (x: number, lean: number) =>
    shapes.push({
      d: `M${x - 11} 50C${x - 12 + lean} 26 ${x - 6 + lean} 12 ${x + lean * 1.6} 4C${x + 4 + lean} 20 ${x + 14} 34 ${x + 13} 50z`,
      fill: '#fff7d6',
      line: INK,
      width: 5,
    });
  if (horns >= 1) {
    horn(66, -14);
    horn(134, 14);
  }
  if (horns >= 2) horn(100, 0);
  // Arms and feet
  shapes.push(
    { d: 'M38 104C18 100 10 116 8 132C20 136 34 130 44 122z', fill: skin, line: INK, width: 5 },
    { d: 'M162 104C182 100 190 116 192 132C180 136 166 130 156 122z', fill: skin, line: INK, width: 5 },
    { d: 'M58 156C44 160 42 174 48 178H88V156z', fill: skin, line: INK, width: 5 },
    { d: 'M142 156C156 160 158 174 152 178H112V156z', fill: skin, line: INK, width: 5 },
    { d: BODIES[body], fill: skin, line: INK, width: 6 }
  );
  if (horns === 3)
    for (const [x, y] of [
      [62, 122],
      [140, 118],
      [128, 142],
    ])
      shapes.push({ d: circle(x, y, 6), fill: 'rgba(0,0,0,0.18)' });

  const places = [[100], [78, 122], [66, 100, 134]][eyes - 1];
  const size = [23, 17, 13][eyes - 1];
  const y = eyes === 3 ? 82 : 84;
  for (const [i, x] of places.entries()) {
    const eyeY = eyes === 3 && i === 1 ? y - 8 : y;
    if (mood === 'beaten') {
      const a = size * 0.6;
      shapes.push({ d: `M${x - a} ${eyeY - a}L${x + a} ${eyeY + a}M${x + a} ${eyeY - a}L${x - a} ${eyeY + a}`, line: INK, width: 7 });
      continue;
    }
    shapes.push(
      { d: circle(x, eyeY, size), fill: WHITE, line: INK, width: 5 },
      { d: circle(x + 3, eyeY + 4, size * 0.44), fill: INK },
      { d: `M${x - size - 3} ${eyeY - size - 1}L${x + size + 3} ${eyeY - size + (x < 100 ? 7 : x > 100 ? -8 : 0)}`, line: INK, width: 7 }
    );
  }
  if (mood === 'beaten')
    shapes.push(
      { d: 'M78 132C86 122 114 122 122 132', line: INK, width: 6 },
      { d: 'M112 128C112 144 128 144 126 130z', fill: '#ff8fab', line: INK, width: 4 }
    );
  else {
    shapes.push({ d: 'M68 118C82 112 118 112 132 118C130 140 116 148 100 148C84 148 70 140 68 118z', fill: '#4a0d1f', line: INK, width: 5 });
    const tooth = (x: number, up = false) =>
      shapes.push({ d: up ? `M${x - 7} 145L${x} 131L${x + 7} 145z` : `M${x - 7} 116L${x} 131L${x + 7} 116z`, fill: WHITE, line: INK, width: 3 });
    if (teeth === 0) tooth(100);
    if (teeth >= 1) [82, 118].forEach((x) => tooth(x));
    if (teeth >= 2) tooth(100);
    if (teeth === 3) [92, 110].forEach((x) => tooth(x, true));
  }
  if (mood === 'hurt')
    shapes.push(
      { d: 'M128 52L156 66L150 78L122 64z', fill: '#fde0b8', line: INK, width: 4 },
      { d: 'M46 128L66 146L58 154L38 136z', fill: '#fde0b8', line: INK, width: 4 }
    );
  return { width: 200, height: 184, shapes };
}

/* ---------- Medals ---------- */

const METALS = ['#d6d3d1', '#e0975a', '#cfd8e3', '#ffd43b', '#7dd3fc'];
const RIBBONS = ['#a8a29e', '#ef4444', '#4452ff', '#16a34a', '#a21caf'];

/** All signs stand around the middle, in a box of about 44. */
const SIGN: Record<MedalSign, string> = {
  kite: 'M0-24L17-3L0 16L-17-3zM0 16C-6 20 6 24 0 29',
  feather: 'M-14 22L-10 12C-20-2-6-22 18-24C20-6 10 12-6 12z',
  flower: `${[0, 1, 2, 3, 4].map((i) => petal(i)).join('')}`,
  sun: star(0, 0, 25, 8, 0.6),
  mountain: 'M-25 19L-8-16L1 1L9-10L25 19z',
  rain: 'M-19 4C-28-10-12-20-6-14C0-26 18-22 16-9C27-8 25 6 16 6H-14C-16 6-18 5-19 4zM-10 12L-14 22M2 12L-2 22M14 12L10 22',
  umbrella: 'M-24 2C-22-30 22-30 24 2C18-4 12-4 8 2C4-4-4-4-8 2C-12-4-18-4-24 2zM0 0V18C0 27-11 26-11 18',
  flag: 'M-18 26V-24M-18-22C-6-30 4-14 20-22V4C4 12-6-4-18 4z',
  leaf: 'M-20 20C-26-10-4-26 22-24C24 2 8 22-20 20zM-20 22L6-8',
  lamp: 'M-24 4C-14 4 14 4 24 4C20 20 8 22 0 22C-8 22-20 20-24 4zM0-26C10-14 8-4 0-4C-8-4-10-14 0-26z',
  star: star(0, 1, 25),
  snow: 'M0-25V25M-22-12L22 12M22-12L-22 12M-7-20L0-13L7-20M-7 20L0 13L7 20',
};
function petal(i: number): string {
  const angle = (i * 2 * Math.PI) / 5 - Math.PI / 2;
  return circle(14 * Math.cos(angle), 14 * Math.sin(angle), 9.5);
}

/** The medal of a month. A grey one with a dashed look was not won. */
export function medalArt({ sign, tier }: Pick<Medal, 'sign' | 'tier'>): Drawing {
  const inside = tier === 0 ? '#c7c3bf' : tier === 1 ? '#fff1c9' : '#ff9db8';
  return {
    width: 120,
    height: 150,
    shapes: [
      { d: 'M34 6H60L74 56L52 68z', fill: RIBBONS[tier], line: INK, width: 5 },
      { d: 'M86 6H60L46 56L68 68z', fill: tier === 0 ? '#e7e5e4' : WHITE, line: INK, width: 5 },
      { d: tier >= 4 ? star(60, 98, 46, 12, 0.88) : circle(60, 98, 42), fill: METALS[tier], line: INK, width: 6 },
      { d: circle(60, 98, 33), fill: 'rgba(255,255,255,0.45)', line: INK, width: 2.5 },
      shift({ d: SIGN[sign], fill: inside, line: INK, width: 4.5 }, 60, 98),
    ],
  };
}

/* ---------- Painting on a canvas ---------- */

export function paint(context: CanvasRenderingContext2D, drawing: Drawing, x: number, y: number, width: number): void {
  context.save();
  context.translate(x, y);
  const scale = width / drawing.width;
  context.scale(scale, scale);
  context.lineJoin = 'round';
  context.lineCap = 'round';
  for (const { d, fill, line, width: thick } of drawing.shapes) {
    const path = new Path2D(d);
    if (fill) {
      context.fillStyle = fill;
      context.fill(path);
    }
    if (!line) continue;
    context.strokeStyle = line;
    context.lineWidth = thick ?? 4;
    context.stroke(path);
  }
  context.restore();
}
