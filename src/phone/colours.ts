import { tell } from './bridge';

type Colour = [red: number, green: number, blue: number, alpha: number];

function read(text: string): Colour {
  const [red = 0, green = 0, blue = 0, alpha = 1] = (text.match(/[\d.]+/g) ?? []).map(Number);
  return [red, green, blue, alpha];
}

/** What is really seen at this point, also through a half transparent cover. */
function colourAt(x: number, y: number): string {
  let seen: Colour = [0, 0, 0, 0];
  for (const el of document.elementsFromPoint(x, y)) {
    const [red, green, blue, alpha] = read(getComputedStyle(el).backgroundColor);
    const more = (1 - seen[3]) * alpha;
    seen = [seen[0] + red * more, seen[1] + green * more, seen[2] + blue * more, seen[3] + more];
    if (seen[3] > 0.99) break;
  }
  return `#${seen
    .slice(0, 3)
    .map((part) => Math.round(Math.min(255, part)).toString(16).padStart(2, '0'))
    .join('')}`;
}

/** The bars of Android above and below the page take the colours of the page, so that both look like one piece. */
export function paintBars(): void {
  let before = '';
  const paint = () => {
    if (document.hidden) return;
    const x = window.innerWidth / 2;
    const [above, below] = [colourAt(x, 1), colourAt(x, window.innerHeight - 2)];
    if (above + below === before) return;
    before = above + below;
    tell('paint', { above, below });
  };
  let waiting = false;
  const soon = () => {
    if (waiting) return;
    waiting = true;
    window.setTimeout(() => {
      waiting = false;
      paint();
    }, 60);
  };
  window.addEventListener('scroll', soon, { passive: true, capture: true });
  window.addEventListener('resize', soon);
  // Another screen, another theme, a window that opens
  new MutationObserver(soon).observe(document.documentElement, {
    attributes: true,
    subtree: true,
    childList: true,
    attributeFilter: ['class', 'data-theme'],
  });
  paint();
}
