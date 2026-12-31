import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import {
  addFolder,
  type App,
  expectRoomFor,
  isFullscreen,
  loaded,
  openApp,
  openLecture,
  openSpeedMenu,
  pickSpeed,
  savedVideos,
  videoNow,
  wait,
} from './app';
import { studentLibrary } from './library';

let app: App;
afterEach(async () => {
  const { errors } = app;
  await app.close();
  expect(errors).toEqual([]);
});

const start = async (options?: Parameters<typeof openApp>[0]) => {
  app = await openApp(options);
  await addFolder(app.page);
  return app.page;
};
const srt = (...lines: string[]) =>
  Buffer.from(
    lines
      .map((line, i) => `${i + 1}\n00:00:${String(i * 4).padStart(2, '0')},000 --> 00:00:${String(i * 4 + 4).padStart(2, '0')},000\n${line}\n`)
      .join('\n')
  );
const caption = (page: App['page']) => page.locator('.captions').innerText();

describe('the keys', () => {
  it.each(['k', 'f'])('count from the moment that the lecture is there: %s', async (key) => {
    // Pressed by the page itself, as nobody else is that fast: right behind the commit that shows the player
    app = await openApp({
      before: () => {
        const press = new MutationObserver(() => {
          if (!document.querySelector('[data-picture]')) return;
          press.disconnect();
          const wanted = sessionStorage.getItem('first-key') ?? '';
          for (const type of ['keydown', 'keyup']) window.dispatchEvent(new KeyboardEvent(type, { key: wanted }));
        });
        press.observe(document, { childList: true, subtree: true });
      },
    });
    const { page } = app;
    await page.evaluate((first) => sessionStorage.setItem('first-key', first), key);
    await addFolder(page);
    if (key === 'k') await expect.poll(async () => (await videoNow(page)).time).toBeGreaterThan(0.3);
    else await expect.poll(() => isFullscreen(page).catch(() => false)).toBe(true);
  });
});

describe('repeat', () => {
  it('starts the playlist from the top, or the same lecture again', async () => {
    const page = await start();
    await pickSpeed(page, 4);
    await openLecture(page, 'Teacher');
    await loaded(page);
    await page.keyboard.press('9');
    await expect.poll(async () => (await videoNow(page)).title, { timeout: 12_000 }).toBe('01 Ratio');

    for (const mode of ['playlist', 'off']) {
      await page.locator('.stage').hover();
      await page.getByRole('button', { name: `Repeat: ${mode}` }).click();
    }
    // 8 seconds at 4x, a short break, and again
    await wait(5600);
    expect(await videoNow(page)).toMatchObject({ title: '01 Ratio', playing: true });
    expect((await videoNow(page)).time).toBeLessThan(7.9);
    expect(await page.locator('.lectures').getByText('2/3 done').count()).toBe(1);
  });

  it('stays between two points', async () => {
    const page = await start();
    await openLecture(page, 'Teacher');
    await loaded(page);
    const jump = (time: number) => page.evaluate((to) => void (window.lecture()!.currentTime = to), time);
    await jump(10);
    await wait(200);
    await page.keyboard.press('[');
    await jump(12);
    await wait(200);
    await page.keyboard.press(']');
    const times: number[] = [];
    for (let i = 0; i < 30; i++) {
      times.push((await videoNow(page)).time);
      await wait(150);
    }
    expect(Math.min(...times)).toBeGreaterThan(9.4);
    expect(Math.max(...times)).toBeLessThan(12.9);
    await page.keyboard.press('\\');
    await wait(3200);
    expect((await videoNow(page)).time).toBeGreaterThan(12.9);
  });
});

it('the wheel changes brightness on the left, volume on the right and over its button', async () => {
  const page = await start();
  const now = () =>
    page.evaluate(() => {
      const el = window.lecture()!;
      return { volume: Math.round(el.volume * 100), brightness: Number(/brightness\(([\d.]+)/.exec(getComputedStyle(el).filter)?.[1] ?? 1) };
    });
  const before = await now();
  const box = (await page.locator('.stage').boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.8, box.y + box.height * 0.4);
  for (let i = 0; i < 4; i++) await page.mouse.wheel(0, 100);
  await expect.poll(now).toEqual({ volume: before.volume - 20, brightness: before.brightness });
  await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.4);
  for (let i = 0; i < 2; i++) await page.mouse.wheel(0, -100);
  await expect.poll(async () => (await now()).brightness).toBeGreaterThan(before.brightness);
  await page.locator('.volume').hover();
  await page.mouse.wheel(0, -100);
  await expect.poll(async () => (await now()).volume).toBe(before.volume - 15);
});

it('picture and sound settings work and leave the speed alone', async () => {
  const page = await start();
  await openLecture(page, 'Teacher');
  await pickSpeed(page, 1.5);
  await page.getByRole('button', { name: 'Picture, sound' }).click();
  const tools = page.getByRole('complementary', { name: 'Study tools' });
  await tools.getByRole('button', { name: 'Voice / Lecture' }).click();
  await tools.getByRole('slider', { name: 'Louder' }).fill('200');
  await tools.getByRole('button', { name: 'Clear board' }).click();
  // The bars show the sound behind the equalizer: without them nothing would be heard
  await expect
    .poll(() => page.locator('.study-bars span').evaluateAll((bars) => bars.some((bar) => bar.getBoundingClientRect().height > 8)), { timeout: 8000 })
    .toBe(true);
  expect(await page.evaluate(() => getComputedStyle(window.lecture()!).filter)).toContain('contrast(1.35)');
  expect(await videoNow(page)).toMatchObject({ rate: 1.5, playing: true });
  await tools.getByRole('button', { name: 'Close study tools' }).click();
  await page.keyboard.press('p');
  await loaded(page);
  await wait(600);
  expect(await videoNow(page)).toMatchObject({ title: '02 Percent', rate: 1.5, playing: true });
});

it('has a place for every button, however small the player is', async () => {
  const page = await start();
  const bar = '.controls-row';
  await expectRoomFor(page, bar);
  // With the mouse on the loudspeaker, its slider comes out
  await expectRoomFor(page, bar, async () => {
    await page.locator('.stage').hover();
    const loudspeaker = page.locator('.volume button');
    if (await loudspeaker.isVisible()) await loudspeaker.hover();
    await wait(250);
  });
  // The study tools take a third of the room
  await page.setViewportSize({ width: 1440, height: 900 });
  await openSpeedMenu(page);
  await page.getByRole('button', { name: 'Notes', exact: true }).click();
  await expectRoomFor(page, bar);
  // What has no room is in a menu
  await page.setViewportSize({ width: 1366, height: 760 });
  await page.locator('.stage').hover();
  await page.getByTestId('more-button').click();
  await page.getByRole('dialog', { name: 'More' }).getByRole('button', { name: 'Notebook', exact: true }).click();
  await page.getByTestId('notebook').waitFor();
});

it('theater mode and the small window of the browser', async () => {
  const page = await start();
  await openLecture(page, 'Teacher');
  const width = async () => (await page.locator('.stage').boundingBox())!.width;
  const normal = await width();
  await page.keyboard.press('t');
  await wait(400);
  expect(await width()).toBeGreaterThan(normal * 1.15);
  await page.keyboard.press('t');
  await wait(400);
  expect(Math.abs((await width()) - normal)).toBeLessThan(2);
  await page.keyboard.press('i');
  await expect.poll(() => page.evaluate(() => document.pictureInPictureElement !== null), { timeout: 5000 }).toBe(true);
  await page.keyboard.press('i');
  await expect.poll(() => page.evaluate(() => document.pictureInPictureElement === null), { timeout: 5000 }).toBe(true);
  expect((await videoNow(page)).playing).toBe(true);
});

describe('captions', () => {
  it('come from a file, in more than one language', async () => {
    const page = await start();
    const add = async (name: string, ...lines: string[]) => {
      await page.locator('.stage').hover();
      await page.getByRole('button', { name: 'Captions', exact: true }).click();
      const chooser = page.waitForEvent('filechooser');
      await page.getByRole('button', { name: 'File for this lecture' }).click();
      await (await chooser).setFiles({ name, mimeType: 'text/plain', buffer: srt(...lines) });
      await wait(300);
    };
    await add('01 Ratio.en.srt', 'Ratio of three to five', 'and so on');
    expect(await caption(page)).toBe('Ratio of three to five');
    await add('01 Ratio.hi.srt', 'तीन और पाँच का अनुपात');
    expect(await caption(page)).toBe('तीन और पाँच का अनुपात');

    await page.getByRole('button', { name: 'Captions', exact: true }).click();
    const size = () => page.locator('.captions-text').evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    const small = await size();
    await page.getByRole('button', { name: 'XXL' }).click();
    await wait(150);
    expect(await size()).toBeGreaterThan(small);
    await page.getByRole('radio', { name: /English/ }).click();
    await wait(150);
    expect(await caption(page)).toBe('Ratio of three to five');
    await page.keyboard.press('Escape');
    await page.keyboard.press('c');
    await wait(150);
    expect(await page.locator('.captions').count()).toBe(0);
  });

  it('find their lectures when many files are added at once', async () => {
    const page = await start();
    await page.locator('.stage').hover();
    await page.getByRole('button', { name: 'Captions', exact: true }).click();
    const chooser = page.waitForEvent('filechooser');
    await page.getByTestId('cc-bulk-files-btn').click();
    await (
      await chooser
    ).setFiles([
      { name: '03 Teacher.srt', mimeType: 'text/plain', buffer: srt('Words of the teacher') },
      { name: '02 Percent.vtt', mimeType: 'text/vtt', buffer: Buffer.from('WEBVTT\n\n00:00.000 --> 00:05.000\nTen percent\n') },
    ]);
    await wait(600);
    await openLecture(page, 'Percent');
    await loaded(page);
    expect(await caption(page)).toBe('Ten percent');
    await openLecture(page, 'Teacher');
    await loaded(page);
    expect(await caption(page)).toBe('Words of the teacher');
  });
});

describe('study timer', () => {
  it('is set in the settings menu, and at its end the video stops for a break', async () => {
    const page = await start();
    await openLecture(page, 'Teacher');
    await openSpeedMenu(page);
    await page.getByRole('button', { name: 'Timer' }).click();
    await page.getByTestId('custom-timer-input').fill('200');
    await page.getByTestId('custom-timer-set-btn').click();
    expect(await page.getByTestId('study-timer-readout').innerText()).toContain('3:20:00');
    await page.getByTestId('custom-timer-input').fill('1');
    await page.getByTestId('custom-timer-set-btn').click();
    await page.getByRole('button', { name: 'Start' }).click();
    expect((await videoNow(page)).playing).toBe(true);
    await page.evaluate(() => {
      const real = Date.now;
      Date.now = () => real() + 61_000;
    });
    await page.getByTestId('break-message').waitFor();
    expect((await videoNow(page)).playing).toBe(false);
    await page.getByRole('button', { name: 'Play the video' }).click();
    await wait(300);
    expect((await videoNow(page)).playing).toBe(true);
    expect(await page.getByTestId('break-message').count()).toBe(0);
  });
});

it('typing never presses a key of the player', async () => {
  const page = await start();
  const keys = 'bfmtjlk 05 xnp [] cid';
  const same = async (what: string, before: Awaited<ReturnType<typeof videoNow>>) => {
    await wait(300);
    const now = await videoNow(page);
    expect([what, now.title, now.playing, now.rate, now.time]).toEqual([what, before.title, before.playing, before.rate, before.time]);
    expect(await isFullscreen(page)).toBe(false);
  };
  await openLecture(page, 'Teacher');
  await wait(700);
  await page.keyboard.press('b');
  await page.getByRole('dialog', { name: 'Quick note' }).waitFor();
  let before = await videoNow(page);
  await page.keyboard.type(keys);
  await same('note', before);
  await page.keyboard.press('Escape');

  await page.keyboard.press('k');
  await wait(200);
  before = await videoNow(page);
  await page.keyboard.press('Control+k');
  await page.keyboard.type(keys);
  await same('search', before);
  await page.keyboard.press('Escape');
  await wait(150);

  await openSpeedMenu(page);
  await page.getByRole('button', { name: 'Timer' }).click();
  await page.getByTestId('custom-timer-input').focus();
  await page.keyboard.type('90k');
  await same('timer', before);
});

it('works in a browser that cannot link folders: files are chosen again after a new start, progress stays', async () => {
  app = await openApp({
    files: [],
    before: () => {
      for (const name of ['showDirectoryPicker', 'showOpenFilePicker']) Reflect.deleteProperty(window, name);
    },
  });
  // The test puts its own folder window into the page, so it must go away again
  const { page } = app;
  await page.addInitScript(() => Reflect.deleteProperty(window, 'showDirectoryPicker'));
  await page.reload();
  const pick = async (button: RegExp) => {
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: button }).first().click();
    await (await chooser).setFiles(['01 Ratio.mp4', '03 Teacher.mp4'].map((name) => fileURLToPath(new URL(`./lectures/${name}`, import.meta.url))));
  };
  await page
    .getByRole('button', { name: /add playlist/i })
    .first()
    .click();
  await pick(/pick files/i);
  await loaded(page);
  await openLecture(page, 'Teacher');
  await loaded(page);
  await wait(6500);
  await page.keyboard.press('k');
  const { time } = await videoNow(page);
  await wait(800);

  await page.reload();
  await page.getByText('Connect this video').waitFor();
  await pick(/choose files/i);
  await loaded(page);
  await wait(400);
  expect(Math.abs((await videoNow(page)).time - time)).toBeLessThan(2.5);
  expect(await savedVideos(page)).toHaveLength(2);
});

it('two tabs cannot overwrite each other', async () => {
  const page = await start();
  await openLecture(page, 'Teacher');
  await loaded(page);
  await wait(1500);
  const second = await app.context.newPage();
  await second.goto(page.url());
  await second.getByRole('dialog').getByRole('button', { name: 'Use this tab' }).click();
  await loaded(second);
  await page.bringToFront();
  await page.getByRole('dialog', { name: 'You use the app in another tab' }).waitFor();
  expect((await videoNow(page)).playing).toBe(false);
  await second.bringToFront();
  await pickSpeed(second, 1.75);
  await wait(1200);
  // Back in the first tab: it shows what the second one has saved
  await page.bringToFront();
  await page.getByRole('button', { name: 'Use this tab' }).click();
  await wait(1500);
  await loaded(page);
  expect((await videoNow(page)).rate).toBe(1.75);
});

it('every screen opens at its top, and Back goes to the place where the student was', async () => {
  app = await openApp({ library: studentLibrary() });
  const { page } = app;
  const y = () => page.evaluate(() => Math.round(window.scrollY));
  const open = async (key: string, name: string) => {
    await page.keyboard.press(key);
    await page.getByRole('heading', { level: 1, name }).waitFor();
    await wait(300);
  };
  // The first time, a screen has to be loaded. After that it is there at once
  for (const [key, name] of [
    ['Alt+3', 'My progress'],
    ['Alt+6', 'Rank and quests'],
    ['Alt+2', 'My playlists'],
  ])
    await open(key, name);
  await open('Alt+3', 'My progress');
  await page.evaluate(() => window.scrollTo(0, 700));
  await wait(200);
  expect(await y()).toBe(700);
  await open('Alt+6', 'Rank and quests');
  expect(await y()).toBe(0);
  await page.goBack();
  await expect.poll(y).toBe(700);
});
