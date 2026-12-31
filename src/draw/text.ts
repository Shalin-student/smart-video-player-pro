import { buildFontString, TextFormatting } from '../lib/pauseCanvas';

export const TEXT_PAD_X = 10;
export const TEXT_PAD_Y = 6;

let shared: CanvasRenderingContext2D | null = null;
/** A small canvas that is only used to measure text. */
export function measuring(): CanvasRenderingContext2D {
  shared ??= document.createElement('canvas').getContext('2d')!;
  return shared;
}

/** The canvas draws with another font until this one is loaded. */
export function loadInkFonts(): Promise<unknown> {
  return Promise.all(['500 20px Jakarta', '700 20px Jakarta'].map((font) => document.fonts.load(font))).catch(() => {});
}

/** Breaks lines that are too long, between two words where it is possible. */
export function wrapText(text: string, format: TextFormatting, maxWidth: number): string {
  const ctx = measuring();
  ctx.font = buildFontString(format);
  const fits = (line: string) => ctx.measureText(line).width <= maxWidth;
  return text
    .split('\n')
    .flatMap((paragraph) => {
      const lines: string[] = [];
      let line = '';
      for (const word of paragraph.split(/(?<=\s)/)) {
        if (line && !fits((line + word).trimEnd())) {
          lines.push(line.trimEnd());
          line = '';
        }
        line += word;
        while (line.length > 1 && !fits(line.trimEnd())) {
          // One word that is longer than the line
          let cut = line.length - 1;
          while (cut > 1 && !fits(line.slice(0, cut))) cut -= 1;
          lines.push(line.slice(0, cut));
          line = line.slice(cut);
        }
      }
      return [...lines, line.trimEnd()];
    })
    .join('\n');
}

/** Heights of a font: above and below the line on which the letters stand, and from the top that the canvas uses. */
function fontHeights(format: TextFormatting): { ascent: number; descent: number; fromTop: number } {
  const ctx = measuring();
  ctx.save();
  ctx.font = buildFontString(format);
  ctx.textBaseline = 'alphabetic';
  const { fontBoundingBoxAscent: ascent, fontBoundingBoxDescent: descent } = ctx.measureText('Hg');
  ctx.textBaseline = 'top';
  const fromTop = ascent - ctx.measureText('Hg').fontBoundingBoxAscent;
  ctx.restore();
  return { ascent, descent, fromTop };
}

/** `y` of a text whose letters must stand on this line. */
export const textTop = (baseline: number, format: TextFormatting) => baseline - fontHeights(format).fromTop - TEXT_PAD_Y;

/**
 * The browser and the canvas put the letters at slightly different heights in a line. This is how far the text
 * field must move down, so that the words do not jump when they are placed on the page.
 */
export function fieldShift(format: TextFormatting, lineStep: number): number {
  const { ascent, descent, fromTop } = fontHeights(format);
  return fromTop - ((lineStep - (ascent + descent)) / 2 + ascent);
}
