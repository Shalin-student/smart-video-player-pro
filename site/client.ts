import { CHAPTERS, clock } from './chapters';
import { HOUR } from './hour';
import { ownTouch } from '../src/app/ownTouch';
import { playStory } from '../src/components/maker/playStory';

/* The front page is a lecture, and this is its player: the bar at the bottom, a board to draw on, and Taara on the timeline. */

const RATES = [1, 1.5, 2];
const TOTAL = CHAPTERS.reduce((sum, { seconds }) => sum + seconds, 0);
const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
const between = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));

export function play(welcome: HTMLElement): void {
  const bar = welcome.querySelector<HTMLElement>('.w-bar')!;
  const track = bar.querySelector<HTMLElement>('.w-track')!;
  const segments = [...track.querySelectorAll<HTMLElement>('i')];
  const slider = track.querySelector('input')!;
  const chapters = CHAPTERS.map(({ id }) => document.getElementById(id)!);
  const time = bar.querySelector<HTMLElement>('[data-clock]')!;
  const rateButton = bar.querySelector<HTMLElement>('[data-rate]')!;
  const isThere = () => welcome.isConnected;

  /* ---------- Where the reader is ---------- */

  /** From 0 at the top to 1 at the end of the last chapter. Every chapter takes its own time, however long it is on this screen. */
  function place(): { at: number; parts: number[] } {
    const { scrollY, innerHeight } = window;
    const last = document.documentElement.scrollHeight - innerHeight;
    // The line that "plays" moves from the top of the screen to its end, so that both ends of the page can be reached
    const line = scrollY + innerHeight * between(scrollY / Math.max(1, last), 0, 1);
    const parts = chapters.map((chapter) => between((line - chapter.offsetTop) / chapter.offsetHeight, 0, 1));
    return { at: parts.reduce((sum, part, i) => sum + part * CHAPTERS[i].seconds, 0) / TOTAL, parts };
  }

  const strip = welcome.querySelector<HTMLElement>('[data-hour]')!;
  const speed = strip.querySelector<HTMLElement>('[data-hour-speed]')!;
  const what = strip.querySelector<HTMLElement>('[data-hour-what]')!;
  const WORDS = { write: 'He writes', talk: 'He explains', quiet: 'Silence' };
  let shown = -1;
  function showHour(): void {
    const box = strip.getBoundingClientRect();
    const from = window.innerHeight * 0.82 - box.height;
    const to = window.innerHeight * 0.16;
    const at = between((from - box.top) / (from - to), 0, 1);
    strip.style.setProperty('--at', at.toFixed(4));
    let passed = 0;
    const now = HOUR.findIndex(([, length]) => (passed += length) >= at * 60);
    if (now === shown) return;
    shown = now;
    const [kind, , rate] = HOUR[Math.max(0, now)];
    speed.textContent = `${rate}×`;
    what.textContent = WORDS[kind];
  }

  /* The timeline can be pulled like the one of a video, and the page goes with it */
  let isHeld = false;
  slider.addEventListener('input', () => {
    stop();
    isHeld = true;
    let left = Number(slider.value);
    let i = 0;
    while (i < CHAPTERS.length - 1 && left > CHAPTERS[i].seconds) left -= CHAPTERS[i++].seconds;
    const line = chapters[i].offsetTop + (left / CHAPTERS[i].seconds) * chapters[i].offsetHeight;
    const last = document.documentElement.scrollHeight - window.innerHeight;
    window.scrollTo({ top: line / (1 + window.innerHeight / Math.max(1, last)), behavior: 'instant' });
  });
  slider.addEventListener('change', () => (isHeld = false));

  let isAsked = false;
  function look(): void {
    isAsked = false;
    if (!isThere()) return;
    const { at, parts } = place();
    segments.forEach((segment, i) => segment.style.setProperty('--done', parts[i].toFixed(3)));
    track.style.setProperty('--at', at.toFixed(4));
    time.textContent = clock(at * TOTAL);
    if (!isHeld) slider.value = String(Math.round(at * TOTAL));
    const chapter = CHAPTERS[Math.max(0, parts.filter((part) => part > 0).length - 1)];
    slider.setAttribute('aria-valuetext', `${time.textContent}, ${chapter.name}`);
    showHour();
  }
  const lookSoon = () => {
    if (isAsked) return;
    isAsked = true;
    requestAnimationFrame(look);
  };
  window.addEventListener('scroll', () => (lookSoon(), run()), { passive: true });
  window.addEventListener('resize', lookSoon);
  bar.hidden = false;
  look();

  /* ---------- Playing the page ---------- */

  let rate = 0;
  let frame = 0;
  const buttons = [...welcome.querySelectorAll<HTMLElement>('[data-play]')];
  buttons.forEach((button) => (button.hidden = false));
  const icon = bar.querySelector<SVGPathElement>('[data-play] path')!;
  const PLAY = icon.getAttribute('d')!;
  const isPlaying = () => frame !== 0;
  function stop(): void {
    cancelAnimationFrame(frame);
    frame = 0;
    icon.setAttribute('d', PLAY);
    buttons[buttons.length - 1].setAttribute('aria-label', 'Play this page');
  }
  function start(): void {
    let last = performance.now();
    let top = window.scrollY;
    icon.setAttribute('d', 'M4.500 3h4v14h-4zM11.500 3h4v14h-4z');
    buttons[buttons.length - 1].setAttribute('aria-label', 'Pause');
    const step = (now: number) => {
      if (!isThere()) return;
      const end = document.documentElement.scrollHeight - window.innerHeight;
      // Every chapter gets the time that is written on it
      const { parts } = place();
      const i = Math.max(
        0,
        parts.findIndex((part) => part < 1)
      );
      top += (chapters[i].offsetHeight / CHAPTERS[i].seconds) * RATES[rate] * Math.min(0.1, (now - last) / 1000);
      last = now;
      window.scrollTo({ top, behavior: 'instant' });
      if (top >= end) stop();
      else frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
  }
  buttons.forEach((button) => button.addEventListener('click', () => (isPlaying() ? stop() : start())));
  // Whoever scrolls takes over
  for (const name of ['wheel', 'touchstart', 'keydown'] as const)
    window.addEventListener(
      name,
      (event) => {
        // The buttons of the bar do that themselves
        if (isPlaying() && (name === 'wheel' || !(event.target as Element | null)?.closest?.('.w-bar'))) stop();
      },
      { passive: true }
    );
  rateButton.addEventListener('click', () => {
    rate = (rate + 1) % RATES.length;
    rateButton.textContent = `${RATES[rate]}×`;
    rateButton.setAttribute('aria-label', `Speed ${RATES[rate]}×`);
  });

  /* ---------- Taara runs along the timeline ---------- */

  let run = () => {};
  void import('../src/universe/runner').then(({ runner }) => {
    const taara = runner(track.querySelector('canvas')!);
    let lastY = window.scrollY;
    let quiet = 0;
    run = () => {
      const { scrollY } = window;
      if (calm.matches || Math.abs(scrollY - lastY) < 1) return;
      taara.run(scrollY > lastY ? 1 : -1);
      lastY = scrollY;
      window.clearTimeout(quiet);
      quiet = window.setTimeout(taara.sit, 180);
    };
  });

  playStory(welcome.querySelector<HTMLElement>('.maker')!);

  /* ---------- The board ---------- */

  const board = welcome.querySelector<HTMLElement>('[data-try]')!;
  const paper = board.querySelector('canvas')!;
  const pens = board.querySelector<HTMLElement>('.w-pens')!;
  const hint = board.querySelector<HTMLElement>('.w-hand')!;
  const ink = paper.getContext('2d')!;
  let colour = '#ffe033';
  let from: { x: number; y: number; id: number } | null = null;
  const ready = () => {
    const wanted = Math.round(paper.clientWidth * Math.min(2, window.devicePixelRatio || 1));
    if (paper.width === wanted) return;
    paper.width = wanted;
    paper.height = Math.round((wanted * 405) / 720);
    ink.lineCap = ink.lineJoin = 'round';
  };
  const pointOf = (event: PointerEvent) => {
    const box = paper.getBoundingClientRect();
    // The figure is turned a little, but not enough to matter here
    return {
      x: ((event.clientX - box.left) / box.width) * paper.width,
      y: ((event.clientY - box.top) / box.height) * paper.height,
      id: event.pointerId,
    };
  };
  const lineTo = (event: PointerEvent) => {
    if (!from) return;
    for (const part of event.getCoalescedEvents?.() ?? [event]) {
      const to = pointOf(part);
      ink.strokeStyle = colour;
      ink.lineWidth = (paper.width / 720) * (event.pointerType === 'pen' ? 4 + event.pressure * 10 : 8);
      ink.beginPath();
      ink.moveTo(from.x, from.y);
      ink.lineTo(to.x, to.y);
      ink.stroke();
      from = to;
    }
  };
  paper.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    ready();
    paper.setPointerCapture(event.pointerId);
    from = pointOf(event);
    pens.hidden = false;
    hint.textContent = 'In the app, the lecture waits below your ink.';
    lineTo(event);
  });
  ownTouch(paper);
  paper.addEventListener('pointermove', (event) => from?.id === event.pointerId && lineTo(event));
  for (const name of ['pointerup', 'pointercancel'] as const) paper.addEventListener(name, () => (from = null));
  pens.addEventListener('click', (event) => {
    const button = (event.target as Element).closest('button');
    if (!button) return;
    if (button.hasAttribute('data-wipe')) {
      ink.clearRect(0, 0, paper.width, paper.height);
      return;
    }
    colour = button.dataset.pen!;
    pens.querySelectorAll('[data-pen]').forEach((pen) => pen.setAttribute('aria-pressed', String(pen === button)));
  });
}
