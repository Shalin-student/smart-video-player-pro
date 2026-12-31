import { vi } from 'vitest';

/** Tests have no browser. In this canvas every letter is half as wide as the font is high. */
export function stubCanvas(): void {
  const ctx = {
    font: '',
    textBaseline: 'alphabetic',
    save: () => undefined,
    restore: () => undefined,
    measureText(text: string) {
      const size = Number(/([\d.]+)px/.exec(this.font)?.[1] ?? 10);
      return { width: text.length * size * 0.5, fontBoundingBoxAscent: this.textBaseline === 'top' ? 0 : size, fontBoundingBoxDescent: size * 0.25 };
    },
  };
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => ctx }) });
}
