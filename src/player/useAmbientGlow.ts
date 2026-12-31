import { RefObject, useEffect } from 'react';

const COLS = 4;
const ROWS = 2;

/** Colours the glow around the player. Works directly on the element, without React. */
export function useAmbientGlow(
  on: boolean,
  playing: boolean,
  glow: RefObject<HTMLDivElement | null>,
  video: RefObject<HTMLVideoElement | null>,
  posterUrl: string | null
): void {
  useEffect(() => {
    if (!on) return;
    const canvas = document.createElement('canvas');
    canvas.width = COLS;
    canvas.height = ROWS;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    let shown = '';
    const paint = (source: CanvasImageSource) => {
      if (!glow.current) return;
      try {
        ctx.drawImage(source, 0, 0, COLS, ROWS);
        const { data } = ctx.getImageData(0, 0, COLS, ROWS);
        const color = (col: number, row: number) => {
          const at = (row * COLS + col) * 4;
          const [r, g, b] = [data[at], data[at + 1], data[at + 2]];
          const mean = (r + g + b) / 3;
          const lift = mean < 55 ? 40 : 12;
          // In steps of 12: a change that nobody sees must not paint the large blurred area again
          return [r, g, b].map((v) => Math.max(0, Math.min(252, Math.round((mean + (v - mean) * 1.6 + lift) / 12) * 12))).join(' ');
        };
        const colors = [color(0, 0), color(3, 0), color(0, 1), color(3, 1)];
        if (colors.join() === shown) return;
        shown = colors.join();
        colors.forEach((value, i) => glow.current?.style.setProperty(`--glow-${i + 1}`, value));
      } catch {
        // Pictures from other websites cannot be read
      }
    };

    if (posterUrl) {
      const poster = new Image();
      poster.crossOrigin = 'anonymous';
      poster.onload = () => paint(poster);
      poster.src = posterUrl;
      return;
    }
    const sample = () => {
      const el = video.current;
      if (el && el.videoWidth > 0 && !document.hidden) paint(el);
    };
    sample();
    if (!playing) {
      const soon = window.setTimeout(sample, 600);
      return () => window.clearTimeout(soon);
    }
    // The colours of a lecture change slowly, and reading a picture back is expensive
    const timer = window.setInterval(sample, 4000);
    return () => window.clearInterval(timer);
  }, [on, playing, glow, video, posterUrl]);
}
