import { formatTime } from '../../utils/format';
import type { Runner } from '../../universe/runner';
import { PARTS, SECONDS } from './story';

const RATES = [1, 1.5, 2];
const HELLOS = ['Namaste!', 'First chai, then code.', 'Back to your lecture!'];
const PLAY = 'M5 2.500v15L17.500 10z';
const PAUSE = 'M4.500 3h4v14h-4zM11.500 3h4v14h-4z';
const AGAIN = 'M10 3.500A6.500 6.500 0 1 0 16.500 10h-2.400A4.100 4.100 0 1 1 10 5.900V9l5.500-4.300L10 .4z';

/**
 * Makes the story in `Maker` play like a lecture. It starts by itself when somebody scrolls to it, and stops when it is out of view.
 * Without this, the whole story just stands on the board. Returns a function that ends it.
 */
export function playStory(root: HTMLElement): () => void {
  const one = <T extends Element = HTMLElement>(name: string) => root.querySelector<T>(name)!;
  const words = [...root.querySelectorAll<HTMLElement>('.maker-part i')];
  const starts = PARTS.flatMap((part) => part.words.map(({ at }) => at));
  const parts = [...root.querySelectorAll<HTMLElement>('[data-part]')];
  const segments = [...root.querySelectorAll<HTMLElement>('[data-to]')];
  const chalk = one('[data-chalk]');
  const clock = one('[data-clock]');
  const track = one('[data-track]');
  const button = one('[data-play]');
  const icon = one<SVGPathElement>('[data-play] path');
  const rateButton = one('[data-rate]');
  const says = one('[data-says]');
  const isCalm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const end = new AbortController();
  const on = { signal: end.signal };

  let time = isCalm ? SECONDS : 0;
  let said = isCalm ? words.length : 0;
  let rate = 0;
  let frame = 0;
  let last = 0;
  let taara: Runner | null = null;
  const isPlaying = () => frame !== 0;

  function show(): void {
    const next = starts.findIndex((at) => at > time);
    const now = next < 0 ? words.length : next;
    for (let i = Math.min(said, now); i < Math.max(said, now); i++) words[i].classList.toggle('is-said', i < now);
    if (said !== now) {
      const word = words[Math.max(0, now - 1)];
      chalk.style.transform = `translate(${word.offsetLeft + word.offsetWidth}px, ${word.offsetTop + word.offsetHeight * 0.62}px)`;
    }
    said = now;
    parts.forEach((part, i) => part.classList.toggle('is-on', time >= PARTS[i].start && time > 0.2));
    PARTS.forEach(({ start, end: stop }, i) => {
      const done = Math.max(0, Math.min(1, (time - start) / (stop - start)));
      segments[i].style.setProperty('--done', done.toFixed(3));
    });
    track.style.setProperty('--at', (time / SECONDS).toFixed(4));
    clock.textContent = formatTime(time);
  }

  function look(): void {
    const isOver = time >= SECONDS;
    icon.setAttribute('d', isPlaying() ? PAUSE : isOver ? AGAIN : PLAY);
    button.setAttribute('aria-label', isPlaying() ? 'Pause' : isOver ? 'Play the story again' : 'Play the story');
    root.classList.toggle('is-playing', isPlaying());
    root.classList.toggle('is-over', isOver);
  }

  let quiet = 0;
  function say(text: string): void {
    says.textContent = text;
    says.hidden = false;
    window.clearTimeout(quiet);
    quiet = window.setTimeout(() => (says.hidden = true), 2600);
  }

  const step = (now: number) => {
    time = Math.min(SECONDS, time + (Math.min(200, now - last) / 1000) * RATES[rate]);
    last = now;
    show();
    if (time < SECONDS) {
      frame = requestAnimationFrame(step);
      return;
    }
    stop();
    say('Your turn!');
  };
  function start(): void {
    if (isPlaying()) return;
    if (time >= SECONDS) time = 0;
    root.classList.add('is-live');
    root.classList.remove('is-waiting');
    last = performance.now();
    frame = requestAnimationFrame(step);
    if (!isCalm) taara?.run(1);
    look();
  }
  function stop(): void {
    cancelAnimationFrame(frame);
    frame = 0;
    taara?.sit();
    look();
  }

  /** The student has pressed something: from now on nothing starts by itself. */
  let isTaken = false;
  button.addEventListener(
    'click',
    () => {
      isTaken = true;
      if (isPlaying()) stop();
      else start();
    },
    on
  );
  track.addEventListener(
    'click',
    (event) => {
      const segment = (event.target as Element).closest<HTMLElement>('[data-to]');
      if (!segment) return;
      isTaken = true;
      const box = segment.getBoundingClientRect();
      const i = segments.indexOf(segment);
      // With the keyboard there is no place inside of the part
      const part = event.detail === 0 ? 0 : (event.clientX - box.left) / box.width;
      time = PARTS[i].start + part * (PARTS[i].end - PARTS[i].start);
      root.classList.add('is-live');
      show();
      if (!isPlaying()) start();
    },
    on
  );
  rateButton.addEventListener(
    'click',
    () => {
      rate = (rate + 1) % RATES.length;
      rateButton.textContent = `${RATES[rate]}×`;
      rateButton.setAttribute('aria-label', `Speed ${RATES[rate]}×`);
    },
    on
  );

  let hello = 0;
  one('[data-hello]').addEventListener(
    'click',
    (event) => {
      const me = event.currentTarget as HTMLElement;
      say(HELLOS[hello++ % HELLOS.length]);
      if (!isCalm)
        me.firstElementChild!.animate([{ translate: '0 0' }, { translate: '0 -7%' }, { translate: '0 0' }], { duration: 380, easing: 'ease-out' });
    },
    on
  );

  let isSeen = false;
  let wasPlaying = false;
  const watcher = new IntersectionObserver(
    ([entry]) => {
      const isHere = entry.isIntersecting;
      if (!isHere) {
        wasPlaying = isPlaying();
        if (wasPlaying) stop();
        return;
      }
      if (!isSeen) {
        isSeen = true;
        void import('../../universe/runner').then(({ runner }) => {
          if (end.signal.aborted) return;
          taara = runner(one<HTMLCanvasElement>('canvas'));
          if (isPlaying() && !isCalm) taara.run(1);
        });
        if (!isCalm && !isTaken) start();
      } else if (wasPlaying) start();
    },
    { threshold: 0.35 }
  );
  watcher.observe(one('.maker-stage'));
  // He waits behind his desk until somebody comes
  if (!isCalm) root.classList.add('is-live', 'is-waiting');
  show();
  look();

  return () => {
    root.classList.remove('is-live', 'is-waiting', 'is-playing', 'is-over');
    end.abort();
    watcher.disconnect();
    window.clearTimeout(quiet);
    cancelAnimationFrame(frame);
    taara?.sit();
  };
}
