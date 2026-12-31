import { PARTS, SECONDS } from './story';

const HELLOS = ['Namaste!', 'First chai, then code.', 'Back to your lecture!'];

/**
 * Lets the story in `Maker` write itself on the board, letter by letter, like a video that nobody has to start: it begins as soon as
 * somebody sees it, and waits while it is out of view. Without this, the whole story just stands on the board.
 * Returns a function that ends it.
 */
export function playStory(root: HTMLElement): () => void {
  const one = <T extends Element = HTMLElement>(name: string) => root.querySelector<T>(name)!;
  const words = [...root.querySelectorAll<HTMLElement>('.maker-part i')];
  const plan = PARTS.flatMap((part) => part.words);
  const parts = [...root.querySelectorAll<HTMLElement>('[data-part]')];
  const chalk = one('[data-chalk]');
  const says = one('[data-says]');
  const isCalm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const end = new AbortController();

  let time = 0;
  /** So many words are complete. */
  let done = 0;
  let frame = 0;
  let last = 0;

  /** Where the hand is: at a part of a word, or on its way from the last one. */
  function moveHand(): void {
    const placeOf = (i: number, part: number) => {
      const word = words[i];
      return [word.offsetLeft + word.offsetWidth * part, word.offsetTop + word.offsetHeight * 0.62];
    };
    const { at, takes } = plan[done];
    let [x, y] = placeOf(done, Math.max(0, (time - at) / takes));
    if (time < at && done > 0) {
      const { at: before, takes: took } = plan[done - 1];
      const way = Math.max(0, (time - before - took) / (at - before - took));
      const [fromX, fromY] = placeOf(done - 1, 1);
      [x, y] = [fromX + (x - fromX) * way, fromY + (y - fromY) * way];
    } else y += Math.sin(time * 40) * 3;
    chalk.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
  }

  function write(): void {
    for (; done < words.length && time >= plan[done].at + plan[done].takes; done++) words[done].classList.add('is-said');
    parts.forEach((part, i) => part.classList.toggle('is-on', time > 0.2 && time >= PARTS[i].start));
    if (done === words.length) return;
    words[done].style.setProperty('--written', Math.max(0, (time - plan[done].at) / plan[done].takes).toFixed(3));
    moveHand();
  }

  let quiet = 0;
  function say(text: string): void {
    says.textContent = text;
    says.hidden = false;
    window.clearTimeout(quiet);
    quiet = window.setTimeout(() => (says.hidden = true), 2600);
  }

  const step = (now: number) => {
    // A tab that was away for a while goes on where it was
    time = Math.min(SECONDS, time + Math.min(200, now - last) / 1000);
    last = now;
    write();
    if (time < SECONDS) {
      frame = requestAnimationFrame(step);
      return;
    }
    stop();
    say('Your turn!');
  };
  function start(): void {
    if (frame || time >= SECONDS) return;
    root.classList.remove('is-waiting');
    root.classList.add('is-playing');
    last = performance.now();
    frame = requestAnimationFrame(step);
  }
  function stop(): void {
    cancelAnimationFrame(frame);
    frame = 0;
    root.classList.remove('is-playing');
  }

  let hello = 0;
  one('[data-hello]').addEventListener(
    'click',
    (event) => {
      const me = event.currentTarget as HTMLElement;
      say(HELLOS[hello++ % HELLOS.length]);
      if (!isCalm)
        me.firstElementChild!.animate([{ translate: '0 0' }, { translate: '0 -7%' }, { translate: '0 0' }], { duration: 380, easing: 'ease-out' });
    },
    { signal: end.signal }
  );

  const watcher = new IntersectionObserver(([entry]) => (entry.isIntersecting ? start() : stop()), { threshold: 0.35 });
  if (!isCalm) {
    // He waits behind his desk until somebody comes
    root.classList.add('is-live', 'is-waiting');
    watcher.observe(one('.maker-stage'));
  }

  return () => {
    end.abort();
    watcher.disconnect();
    window.clearTimeout(quiet);
    stop();
    root.classList.remove('is-live', 'is-waiting');
  };
}
