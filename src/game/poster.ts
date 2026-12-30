import { parseLocalDateKey } from '../lib/playlistAnalytics';
import { formatDurationHuman } from '../utils/format';
import { star } from './art';
import type { PaletteColors } from './items';
import { rankAt } from './ranks';
import type { HeatDay, Recap, RecapKind } from './wrapped';

export type PosterFormat = 'story' | 'square';
export const POSTER_SIZE: Record<PosterFormat, { width: number; height: number; about: string }> = {
  story: { width: 1080, height: 1920, about: 'WhatsApp and Instagram story' },
  square: { width: 1080, height: 1080, about: 'Post, LinkedIn' },
};

export interface PosterLook {
  /** The picture of the rank. */
  badge: CanvasImageSource | null;
  format: PosterFormat;
  /** Null: the picture says nothing about who it is. */
  name: string | null;
  title?: string;
  photo?: CanvasImageSource | null;
  colors: PaletteColors;
  /** Leaves out the names of playlists. */
  isPrivate: boolean;
}

export const POSTER_COLORS: PaletteColors = {
  canvas: '#f5f0e4',
  hover: '#fff3b0',
  blue: '#4452ff',
  yellow: '#ffe033',
  mint: '#6ee7b7',
  lavender: '#c4b5fd',
  pink: '#ffa8c5',
  orange: '#ffb366',
};

const INK = '#0a0a0a';
const WHITE = '#ffffff';
const HEAD = `'Bricolage', 'Nirmala UI', 'Noto Sans Devanagari', 'Noto Sans Gujarati', system-ui, sans-serif`;
const BODY = `'Jakarta', 'Nirmala UI', 'Noto Sans Devanagari', 'Noto Sans Gujarati', system-ui, sans-serif`;
const NUM = `'JetBrains', ui-monospace, Consolas, monospace`;
const HEAT = ['#e7e2d6', '#c9cdff', '#8d96ff', '#4452ff', '#1c2494'];
const GROUND: Record<RecapKind, keyof PaletteColors> = { week: 'yellow', month: 'mint', year: 'blue', playlist: 'pink' };

interface TextOptions {
  size: number;
  font?: string;
  weight?: number;
  color?: string;
  align?: CanvasTextAlign;
  /** Longer texts get smaller letters, down to 60 percent, and then three dots. */
  most?: number;
}

/** Draws with thick lines and hard shadows, like the app. */
class Pen {
  constructor(readonly context: CanvasRenderingContext2D) {}

  text(words: string, x: number, y: number, { size, font = BODY, weight = 700, color = INK, align = 'left', most }: TextOptions): number {
    const { context } = this;
    context.fillStyle = color;
    context.textAlign = align;
    context.textBaseline = 'alphabetic';
    const set = (px: number) => (context.font = `${weight} ${px}px ${font}`);
    let px = size;
    set(px);
    while (most && px > size * 0.6 && context.measureText(words).width > most) set((px -= 1));
    let shown = words;
    while (most && shown.length > 1 && context.measureText(shown).width > most) shown = `${shown.replace(/…$/, '').slice(0, -1).trimEnd()}…`;
    context.fillText(shown, x, y);
    return context.measureText(shown).width;
  }

  /** Breaks a text into lines and returns the y after the last one. */
  lines(words: string, x: number, y: number, most: number, high: number, count: number, options: TextOptions): number {
    const { context } = this;
    context.font = `${options.weight ?? 700} ${options.size}px ${options.font ?? BODY}`;
    const lines = [''];
    for (const word of words.split(' ')) {
      const longer = `${lines[lines.length - 1]} ${word}`.trim();
      if (lines[lines.length - 1] && context.measureText(longer).width > most && lines.length < count) lines.push(word);
      else lines[lines.length - 1] = longer;
    }
    lines.forEach((line, i) => this.text(line, x, y + i * high, { ...options, most }));
    return y + (lines.length - 1) * high;
  }

  box(x: number, y: number, width: number, height: number, fill: string, shadow = 12, line = 7): void {
    const { context } = this;
    if (shadow > 0) {
      context.fillStyle = INK;
      context.fillRect(x + shadow, y + shadow, width, height);
    }
    context.fillStyle = fill;
    context.fillRect(x, y, width, height);
    context.lineWidth = line;
    context.strokeStyle = INK;
    context.lineJoin = 'miter';
    context.strokeRect(x, y, width, height);
  }

  /** Runs `draw` around a point that is turned a little, like a sticker. */
  turned(x: number, y: number, degrees: number, draw: () => void): void {
    const { context } = this;
    context.save();
    context.translate(x, y);
    context.rotate((degrees * Math.PI) / 180);
    draw();
    context.restore();
  }

  shape(d: string, fill: string, line = 7): void {
    const { context } = this;
    const path = new Path2D(d);
    context.fillStyle = fill;
    context.fill(path);
    if (line === 0) return;
    context.lineWidth = line;
    context.lineJoin = 'round';
    context.strokeStyle = INK;
    context.stroke(path);
  }

  /** A sticker with a short text. */
  sticker(words: string, x: number, y: number, degrees: number, fill: string, size: number): void {
    const { context } = this;
    context.font = `800 ${size}px ${HEAD}`;
    const width = context.measureText(words).width + size;
    this.turned(x, y, degrees, () => {
      this.box(-width / 2, -size * 0.85, width, size * 1.7, fill, 8, 6);
      this.text(words, 0, size * 0.33, { size, font: HEAD, weight: 800, align: 'center' });
    });
  }
}

const inDays = (n: number) => (n === 1 ? 'day' : 'days');

/** Dots that get smaller, as in an old comic. */
function dots(pen: Pen, x: number, y: number, columns: number, rows: number, step: number, color: string): void {
  const { context } = pen;
  context.fillStyle = color;
  for (let row = 0; row < rows; row++)
    for (let column = 0; column < columns; column++) {
      const size = (step / 2.3) * (1 - (row + column) / (rows + columns));
      context.beginPath();
      context.arc(x + column * step + (row % 2) * (step / 2), y + row * step, Math.max(0, size), 0, 2 * Math.PI);
      context.fill();
    }
}

function drawHeat(pen: Pen, recap: Recap, x: number, y: number, width: number, height: number): void {
  const { context } = pen;
  const cell = (day: HeatDay, cx: number, cy: number, w: number, h: number, line: number) => {
    context.fillStyle = day.level === null ? 'rgba(0,0,0,0.05)' : HEAT[day.level];
    context.fillRect(cx, cy, w, h);
    if (line === 0) return;
    context.lineWidth = line;
    context.strokeStyle = day.level === null ? 'rgba(0,0,0,0.18)' : INK;
    context.strokeRect(cx, cy, w, h);
  };
  const days = recap.heat;
  if (days.length <= 7) {
    // A week: one bar for each day
    const most = Math.max(60, ...days.map((day) => day.minutes));
    const step = width / 7;
    days.forEach((day, i) => {
      const bar = Math.max(day.minutes > 0 ? 12 : 4, ((height - 78) * day.minutes) / most);
      const cx = x + i * step + step * 0.16;
      cell(day, cx, y + height - 42 - bar, step * 0.68, bar, 4);
      const letter = parseLocalDateKey(day.day).toLocaleDateString('en-GB', { weekday: 'short' });
      pen.text(letter, cx + step * 0.34, y + height - 6, { size: 26, align: 'center', weight: 800 });
      if (day.minutes >= 1)
        pen.text(formatDurationHuman(day.minutes * 60), cx + step * 0.34, y + height - 54 - bar, {
          size: 22,
          align: 'center',
          font: NUM,
          most: step,
        });
    });
    return;
  }
  if (days.length <= 62) {
    // Days in rows. Of all possible numbers of columns, the one with the largest squares
    const gap = 9;
    const sizeWith = (columns: number) => {
      const rows = Math.ceil(days.length / columns);
      return { columns, wide: (width - gap * (columns - 1)) / columns, high: (height - gap * (rows - 1)) / rows };
    };
    const least = (size: { wide: number; high: number }) => Math.min(size.wide, size.high);
    const { columns, wide, high } = Array.from({ length: 17 }, (_, i) => sizeWith(i + 7)).reduce((best, size) =>
      least(size) > least(best) ? size : best
    );
    days.forEach((day, i) => {
      const cx = x + (i % columns) * (wide + gap);
      const cy = y + Math.floor(i / columns) * (high + gap);
      cell(day, cx, cy, wide, high, 4);
      const size = Math.min(26, least({ wide, high }) * 0.5);
      pen.text(String(parseLocalDateKey(day.day).getDate()), cx + wide / 2, cy + high / 2 + size * 0.36, {
        size,
        weight: 800,
        align: 'center',
        color: day.level === null ? 'rgba(0,0,0,0.35)' : day.level >= 3 ? WHITE : INK,
      });
    });
    return;
  }
  // Weeks as columns, like the calendar of the coding sites
  const before = (parseLocalDateKey(days[0].day).getDay() + 6) % 7;
  const columns = Math.ceil((days.length + before) / 7);
  const step = Math.min(width / columns, height / 7);
  const wide = Math.min(width / columns, step * 2.4);
  const left = x + (width - columns * wide) / 2;
  days.forEach((day, i) => {
    const at = i + before;
    const gap = Math.max(2, step * 0.14);
    cell(day, left + Math.floor(at / 7) * wide, y + (height - 7 * step) / 2 + (at % 7) * step, wide - gap, step - gap, 0);
  });
}

/** The letters of the app must be there before the first word is drawn. */
export async function loadLetters(): Promise<void> {
  await Promise.all(
    [`800 40px 'Bricolage'`, `700 40px 'Jakarta'`, `800 40px 'Jakarta'`, `700 40px 'JetBrains'`].map((font) => document.fonts.load(font))
  ).catch(() => {});
}

export function drawPoster(canvas: HTMLCanvasElement, recap: Recap, look: PosterLook): void {
  const { width, height } = POSTER_SIZE[look.format];
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d')!;
  const pen = new Pen(context);
  const { colors } = look;
  const ground = GROUND[recap.kind];
  const isDark = ground === 'blue';
  const onGround = isDark ? WHITE : INK;

  context.fillStyle = colors[ground];
  context.fillRect(0, 0, width, height);
  dots(pen, 20, height - 330, 14, 9, 40, isDark ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.09)');
  pen.shape(star(width - 30, 40, look.format === 'story' ? 270 : 210, 14, 0.78, 0.1), isDark ? colors.yellow : colors.blue, 9);
  if (look.format === 'story') story(pen, recap, look, onGround);
  else square(pen, recap, look, onGround);

  context.lineWidth = 26;
  context.lineJoin = 'miter';
  context.strokeStyle = INK;
  context.strokeRect(0, 0, width, height);
}

/** What stands on the green sticker: the level of a playlist, or how the rating changed. */
function prize(pen: Pen, recap: Recap, colors: PaletteColors, x: number, y: number, size: number): void {
  if (recap.level) pen.sticker(`Level ${recap.level}`, x, y, 5, colors.mint, size);
  else if (recap.change !== 0) pen.sticker(`${signed(recap.change)} rating`, x, y, 5, recap.change > 0 ? colors.mint : colors.pink, size);
}
const signed = (n: number) => `${n >= 0 ? '+' : '−'}${Math.abs(n)}`;

function brand(pen: Pen, x: number, y: number, when: string): void {
  pen.context.font = `800 28px ${BODY}`;
  const words = 'Smart Video Player Pro';
  const width = pen.context.measureText(words).width;
  pen.context.fillStyle = INK;
  pen.context.fillRect(x, y, width + 84, 58);
  pen.shape(`M${x + 24} ${y + 15}L${x + 24} ${y + 43}L${x + 48} ${y + 29}z`, '#ffe033', 0);
  pen.text(words, x + 62, y + 39, { size: 28, weight: 800, color: WHITE });
  pen.context.font = `800 28px ${BODY}`;
  const long = pen.context.measureText(when).width + 36;
  pen.box(x + width + 104, y + 3, long, 52, WHITE, 6, 5);
  pen.text(when, x + width + 104 + long / 2, y + 39, { size: 28, weight: 800, align: 'center' });
}

function rankBox(pen: Pen, recap: Recap, badge: PosterLook['badge'], x: number, y: number, width: number, height: number): void {
  const rank = rankAt(recap.rating);
  pen.box(x, y, width, height, rank.color);
  const size = Math.min(width * 0.46, height * 0.94);
  if (badge) pen.context.drawImage(badge, x + 12, y + (height - size) / 2, size, size);
  const left = x + size + 24;
  const most = width - size - 40;
  pen.text('My rank', left, y + height * 0.27, { size: 26, weight: 800 });
  const last = pen.lines(rank.title, left, y + height * 0.27 + 44, most, 40, 2, { size: 38, font: HEAD, weight: 800 });
  pen.text(String(recap.rating), left, last + 68, { size: 62, font: NUM, weight: 800, most });
}

function typeBox(pen: Pen, recap: Recap, x: number, y: number, width: number, height: number, fill: string): void {
  pen.box(x, y, width, height, fill);
  pen.text('I am a', x + 30, y + height * 0.24, { size: 26, weight: 800 });
  const last = pen.lines(recap.archetype.name, x + 30, y + height * 0.24 + 62, width - 56, 58, 2, { size: 56, font: HEAD, weight: 800 });
  pen.lines(recap.archetype.about, x + 30, last + 46, width - 56, 34, 2, { size: 26 });
}

function factBox(pen: Pen, value: string, name: string, x: number, y: number, width: number, height: number, fill: string): void {
  pen.box(x, y, width, height, fill, 10, 6);
  pen.text(value, x + width / 2, y + height * 0.52, { size: 58, font: HEAD, weight: 800, align: 'center', most: width - 28 });
  pen.text(name, x + width / 2, y + height * 0.8, { size: 27, weight: 700, align: 'center', most: width - 24 });
}

function factsOf(recap: Recap): [string, string][] {
  const finished: [string, string] = recap.ofLectures
    ? [`${recap.lectures} / ${recap.ofLectures}`, 'lectures']
    : [String(recap.lectures), recap.lectures === 1 ? 'lecture finished' : 'lectures finished'];
  const facts: [string, string][] = [finished, [`${recap.days}`, `study ${inDays(recap.days)}`]];
  if (recap.longest >= 10) facts.push([formatDurationHuman(recap.longest * 60), 'longest focus']);
  else facts.push([String(recap.streak), `${inDays(recap.streak)} in a row`]);
  return facts;
}

/** Who made it, at the bottom. A private picture without a name only has the challenge. */
function signature(pen: Pen, look: PosterLook, x: number, y: number, width: number, color: string): void {
  let left = x;
  if (look.name !== null) {
    const { context } = pen;
    context.save();
    context.beginPath();
    context.arc(x + 40, y, 40, 0, 2 * Math.PI);
    context.fillStyle = WHITE;
    context.fill();
    context.clip();
    if (look.photo) context.drawImage(look.photo, x, y - 40, 80, 80);
    context.restore();
    if (!look.photo) pen.text((look.name || 'L')[0].toUpperCase(), x + 40, y + 16, { size: 46, font: HEAD, weight: 800, align: 'center' });
    context.beginPath();
    context.arc(x + 40, y, 40, 0, 2 * Math.PI);
    context.lineWidth = 7;
    context.strokeStyle = INK;
    context.stroke();
    left = x + 102;
    pen.text(look.name || 'Learner', left, y + (look.title ? -2 : 13), { size: 38, font: HEAD, weight: 800, color, most: width * 0.48 });
    if (look.title) pen.text(look.title, left, y + 32, { size: 26, weight: 700, color, most: width * 0.48 });
  }
  pen.sticker('Can you beat me?', x + width - 178, y, -3, look.colors.orange, 34);
}

function topBox(pen: Pen, recap: Recap, x: number, y: number, width: number, height: number, colors: PaletteColors): void {
  pen.box(x, y, width, height, WHITE);
  pen.text('Where my time went', x + 30, y + 44, { size: 28, weight: 800 });
  const most = Math.max(...recap.top.map((item) => item.minutes));
  const step = (height - 62) / recap.top.length;
  recap.top.forEach((item, i) => {
    const line = y + 60 + i * step;
    const time = formatDurationHuman(item.minutes * 60);
    pen.context.fillStyle = [colors.yellow, colors.mint, colors.pink][i];
    pen.context.fillRect(x + 30, line, Math.max(14, (width - 60) * (item.minutes / most)), step - 9);
    pen.text(item.name, x + 44, line + step / 2 + 5, { size: 27, weight: 800, most: width - 250 });
    pen.text(time, x + width - 40, line + step / 2 + 5, { size: 26, font: NUM, align: 'right' });
  });
}

function story(pen: Pen, recap: Recap, look: PosterLook, onGround: string): void {
  const { colors } = look;
  const [x, width] = [76, 916];
  brand(pen, x, 118, recap.when);
  pen.text(recap.heading[0], x, 306, { size: 88, font: HEAD, weight: 800, color: onGround, most: 700 });
  pen.text(recap.heading[1], x - 6, 474, { size: 196, font: HEAD, weight: 800, color: onGround, most: width });

  // The playlist has its name in the big box, when it may be seen
  const name = !look.isPrivate ? recap.playlist : undefined;
  const big = name ? 344 : 296;
  pen.box(x, 528, width, big, WHITE, 16, 8);
  if (name) pen.text(name, x + 40, 594, { size: 40, weight: 800, most: width - 80 });
  pen.text(formatDurationHuman(recap.minutes * 60), x + 32, 528 + big - 88, { size: 212, font: HEAD, weight: 800, most: width - 64 });
  pen.text('of real, honest study', x + 40, 528 + big - 30, { size: 38, weight: 700 });
  prize(pen, recap, colors, x + width - 128, 528 + big - 16, 42);

  let y = 528 + big + 44;
  const half = (width - 28) / 2;
  rankBox(pen, recap, look.badge, x, y, half, 256);
  typeBox(pen, recap, x + half + 28, y, half, 256, colors.lavender);
  y += 256 + 38;

  const third = (width - 48) / 3;
  factsOf(recap).forEach(([value, words], i) =>
    factBox(pen, value, words, x + i * (third + 24), y, third, 152, [colors.orange, colors.pink, colors.yellow][i])
  );
  y += 152 + 38;

  const showsTop = !look.isPrivate && recap.top.length > 0;
  const end = 1764;
  const heat = showsTop ? (end - y) * 0.46 : end - y;
  pen.box(x, y, width, heat, WHITE);
  drawHeat(pen, recap, x + 30, y + 28, width - 60, heat - 52);
  if (showsTop) topBox(pen, recap, x, y + heat + 34, width, end - y - heat - 34, colors);
  signature(pen, look, x, 1836, width, onGround);
}

function square(pen: Pen, recap: Recap, look: PosterLook, onGround: string): void {
  const { colors } = look;
  const [x, width] = [58, 952];
  brand(pen, x, 54, recap.when);
  const name = !look.isPrivate ? recap.playlist : undefined;
  if (name) pen.lines(name, x, 174, 740, 62, 2, { size: 60, font: HEAD, weight: 800, color: onGround });
  else pen.text(recap.heading.join(' '), x, 226, { size: 104, font: HEAD, weight: 800, color: onGround, most: 760 });

  const left = 540;
  pen.box(x, 262, left, 272, WHITE, 14, 8);
  pen.text(formatDurationHuman(recap.minutes * 60), x + 28, 446, { size: 168, font: HEAD, weight: 800, most: left - 56 });
  pen.text('of real, honest study', x + 32, 492, { size: 33, weight: 700 });
  prize(pen, recap, colors, x + left - 86, 286, 34);
  rankBox(pen, recap, look.badge, x + left + 30, 262, width - left - 30, 272);

  const third = (width - 48) / 3;
  factsOf(recap).forEach(([value, words], i) =>
    factBox(pen, value, words, x + i * (third + 24), 570, third, 132, [colors.orange, colors.pink, colors.yellow][i])
  );

  pen.box(x, 736, width * 0.62, 206, WHITE);
  drawHeat(pen, recap, x + 24, 758, width * 0.62 - 48, 164);
  pen.box(x + width * 0.62 + 24, 736, width * 0.38 - 24, 206, colors.lavender);
  const at = x + width * 0.62 + 46;
  const most = width * 0.38 - 66;
  pen.text('I am a', at, 780, { size: 23, weight: 800 });
  const last = pen.lines(recap.archetype.name, at, 828, most, 44, 2, { size: 42, font: HEAD, weight: 800 });
  pen.lines(recap.archetype.about, at, last + 34, most, 28, 2, { size: 22 });
  signature(pen, look, x, 1004, width, onGround);
}

export const toPng = (canvas: HTMLCanvasElement): Promise<Blob | null> => new Promise((done) => canvas.toBlob(done, 'image/png'));
