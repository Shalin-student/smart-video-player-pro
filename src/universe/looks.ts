import type { MoonKind, StarState } from './sky';

/** The colours of the sky. Neobrutalism has flat stars with ink lines, the other themes have soft lights. */
export interface Look {
  /** Ink lines and hard shadows, or glow. */
  isBold: boolean;
  space: string;
  dust: string;
  /** Behind a constellation. */
  cloud: string;
  /** Around a constellation that is finished. */
  halo: string;
  /** Around the light of the telescope. */
  shade: string;
  stars: Record<StarState, string>;
  line: string;
  way: string;
  wayLit: string;
  energy: string;
  /** Letters on the sky, and their edge. */
  text: string;
  textEdge: string;
  label: { ground: string; text: string; line: string };
  moons: Record<MoonKind, string>;
}

const BOLD_INK = '#0a0a0a';

export function lookOf(theme: string, root: HTMLElement = document.documentElement): Look {
  const css = getComputedStyle(root);
  const color = (name: string, other: string) => css.getPropertyValue(`--${name}`).trim() || other;
  const moons = {
    note: color('yellow', '#ffe033'),
    cut: color('pink', '#ffa8c5'),
    page: color('mint', '#6ee7b7'),
    picture: color('orange', '#ffb366'),
  };
  if (theme === 'neobrutalism')
    return {
      isBold: true,
      space: color('blue', '#4452ff'),
      dust: 'rgba(255,255,255,0.2)',
      cloud: `color-mix(in srgb, ${color('blue', '#4452ff')} 62%, #06083c)`,
      halo: color('yellow', '#ffe033'),
      shade: 'rgba(6,8,60,0.62)',
      stars: { dim: '#5b63b8', going: '#ffffff', done: '#fff3b0', earned: color('yellow', '#ffe033') },
      line: BOLD_INK,
      way: 'rgba(6,8,60,0.75)',
      wayLit: color('yellow', '#ffe033'),
      energy: '#ffffff',
      text: '#ffffff',
      textEdge: BOLD_INK,
      label: { ground: '#ffffff', text: BOLD_INK, line: BOLD_INK },
      moons,
    };
  if (theme === 'alabaster')
    return {
      isBold: false,
      space: '#eaf0f9',
      dust: 'rgba(37,99,235,0.14)',
      cloud: 'rgba(37,99,235,0.08)',
      halo: 'rgba(245,158,11,0.34)',
      shade: 'rgba(15,23,42,0.42)',
      stars: { dim: '#c4cfdf', going: '#60a5fa', done: '#fcd34d', earned: '#f59e0b' },
      line: '#64748b',
      way: '#b9c6d8',
      wayLit: '#f59e0b',
      energy: '#ffffff',
      text: '#0f172a',
      textEdge: '#ffffff',
      label: { ground: '#ffffff', text: '#0f172a', line: 'rgba(15,23,42,0.2)' },
      moons: { note: '#f59e0b', cut: '#ec4899', page: '#10b981', picture: '#f97316' },
    };
  const isBlack = theme === 'oled';
  return {
    isBold: false,
    space: isBlack ? '#000000' : '#0b0d16',
    dust: 'rgba(255,255,255,0.18)',
    cloud: isBlack ? 'rgba(46,103,248,0.13)' : 'rgba(91,93,237,0.15)',
    halo: 'rgba(251,191,36,0.3)',
    shade: 'rgba(0,0,0,0.66)',
    stars: { dim: '#4b526b', going: '#a5b4fc', done: '#fde68a', earned: color('yellow', '#fbbf24') },
    line: isBlack ? '#34343f' : 'rgba(255,255,255,0.3)',
    way: 'rgba(148,163,184,0.28)',
    wayLit: color('yellow', '#fbbf24'),
    energy: '#ffffff',
    text: '#f8fafc',
    textEdge: isBlack ? '#000000' : '#0b0d16',
    label: { ground: color('card', '#151824'), text: '#f8fafc', line: 'rgba(255,255,255,0.22)' },
    moons,
  };
}
