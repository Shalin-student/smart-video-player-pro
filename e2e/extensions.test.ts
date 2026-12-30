import { afterEach, describe, expect, it } from 'vitest';
import { addFolder, type App, openApp, openLecture, openSpeedMenu, pickSpeed, realSpeed, videoNow, wait } from './app';

// Browser extensions for video speed can hold every video of a page at their own speed.
// These are small imitations of what they do. They all want 1x.

let app: App;
afterEach(async () => {
  const { errors } = app;
  await app.close();
  expect(errors).toEqual([]);
});

/** Puts its own functions in place of the browser's. The page asks for 2x, reads back 2x, and the video runs at 1x. */
function replacesFunctions() {
  const media = HTMLMediaElement.prototype;
  const inPage = window === window.top;
  const found = new Set<HTMLMediaElement>();
  const answers = new WeakMap<HTMLMediaElement, number>();
  const real = Object.getOwnPropertyDescriptor(media, 'playbackRate')!;
  const hold = (el: HTMLMediaElement) => {
    if (real.get!.call(el) !== 1) real.set!.call(el, 1);
  };
  const find = (el: unknown) => {
    if (!inPage || !(el instanceof HTMLMediaElement)) return;
    found.add(el);
    hold(el);
  };
  const listen = (place: Window | ShadowRoot) => {
    for (const name of ['play', 'playing', 'timeupdate', 'loadedmetadata', 'ratechange'])
      place.addEventListener(
        name,
        (event) => {
          find(event.target);
          if (name === 'ratechange') event.stopImmediatePropagation();
        },
        true
      );
  };
  for (const name of ['playbackRate', 'defaultPlaybackRate'] as const) {
    const own = Object.getOwnPropertyDescriptor(media, name)!;
    Object.defineProperty(media, name, {
      configurable: true,
      get(this: HTMLMediaElement) {
        return inPage ? (answers.get(this) ?? 1) : own.get!.call(this);
      },
      set(this: HTMLMediaElement, rate: number) {
        if (inPage) answers.set(this, rate);
        else own.set!.call(this, rate);
      },
    });
  }
  for (const name of ['play', 'pause', 'load'] as const) {
    const run = media[name] as () => unknown;
    Object.assign(media, {
      [name](this: HTMLMediaElement) {
        const answer = run.call(this);
        find(this);
        return answer;
      },
    });
  }
  const attach = Element.prototype.attachShadow;
  Element.prototype.attachShadow = function (init) {
    const root = attach.call(this, init);
    if (inPage) listen(root);
    return root;
  };
  listen(window);
  setInterval(() => found.forEach(hold), 250);
}

/** Hears every event of every video first, sets its own speed again, and lets nobody else hear about it. */
function setsItsSpeedAgain() {
  for (const name of ['ratechange', 'play', 'loadedmetadata'])
    document.addEventListener(
      name,
      (event) => {
        const el = event.target;
        if (!(el instanceof HTMLMediaElement)) return;
        if (el.playbackRate !== 1) el.playbackRate = 1;
        if (name === 'ratechange') event.stopImmediatePropagation();
      },
      true
    );
}

/** Has more rights than a page: looks into closed boxes, and its functions cannot be told from the browser's. */
function seesEverything() {
  if (window !== window.top) return;
  const real = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'playbackRate')!;
  const answers = new WeakMap<object, number>();
  const boxes: ShadowRoot[] = [];
  Object.defineProperty(HTMLMediaElement.prototype, 'playbackRate', {
    configurable: true,
    get: new Proxy(real.get!, { apply: (_, el) => answers.get(el) ?? 1 }),
    set: new Proxy(real.set!, { apply: (_, el, [rate]) => void answers.set(el, rate) }),
  });
  Element.prototype.attachShadow = new Proxy(Element.prototype.attachShadow, {
    apply(run, host, args) {
      const box = Reflect.apply(run, host, args);
      boxes.push(box);
      return box;
    },
  });
  setInterval(() => boxes.forEach((box) => box.querySelectorAll('video').forEach((el) => real.set!.call(el, 1))), 100);
}

/** Its functions look like the browser's and do nothing at all. */
function answersOnly() {
  if (window !== window.top) return;
  const real = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'playbackRate')!;
  const answers = new WeakMap<object, number>();
  Object.defineProperty(HTMLMediaElement.prototype, 'playbackRate', {
    configurable: true,
    get: new Proxy(real.get!, { apply: (_, el) => answers.get(el) ?? 1 }),
    set: new Proxy(real.set!, { apply: (_, el, [rate]) => void answers.set(el, rate) }),
  });
}

const start = async (before: () => void) => {
  app = await openApp({ before });
  await addFolder(app.page);
  await openLecture(app.page, 'Teacher');
  return app.page;
};

describe('an extension that holds the speed of videos cannot reach the lecture', () => {
  for (const extension of [replacesFunctions, setsItsSpeedAgain]) {
    it(extension.name, async () => {
      const page = await start(extension);
      for (const rate of [2, 1.25, 4]) {
        await pickSpeed(page, rate);
        await wait(300);
        const real = await realSpeed(page);
        expect(real).toBeGreaterThan(rate * 0.85);
        expect(real).toBeLessThan(rate * 1.15);
      }
      await page.keyboard.press('p');
      await wait(900);
      expect(await videoNow(page)).toMatchObject({ title: '02 Percent', playing: true });
      expect(await realSpeed(page, 800)).toBeGreaterThan(3.2);
      expect(await page.getByTestId('speed-held').count()).toBe(0);
    });
  }

  it('answersOnly: the player measures the real speed and helps itself', async () => {
    const page = await start(answersOnly);
    await pickSpeed(page, 2);
    await expect.poll(() => realSpeed(page, 1000), { timeout: 12_000 }).toBeGreaterThan(1.7);
    expect(await page.getByTestId('speed-held').count()).toBe(0);
  });
});

it('when an extension reaches the lecture after all, the student is told the real speed', async () => {
  const page = await start(seesEverything);
  await pickSpeed(page, 1);
  await wait(5000);
  expect(await page.getByTestId('speed-held').count()).toBe(0);
  await pickSpeed(page, 1.75);
  const message = page.getByTestId('speed-held');
  await message.waitFor({ timeout: 15_000 });
  expect(await message.textContent()).toContain('holds the video at 1×');
  await page.getByText('Open the speed menu to see what helps').waitFor();
  // At the speed that the extension wants, there is nothing to complain about
  await pickSpeed(page, 1);
  await expect.poll(() => message.count(), { timeout: 15_000 }).toBe(0);
  await page.keyboard.press('Escape');
  await openSpeedMenu(page);
  expect(await message.count()).toBe(0);
});
