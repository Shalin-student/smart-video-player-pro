import type { Page } from 'playwright-core';
import { afterEach, describe, expect, it } from 'vitest';
import {
  addFolder,
  type App,
  drag,
  inkIn,
  loaded,
  openApp,
  openLecture,
  openNotebook,
  type Point,
  savedLibrary,
  savedVideos,
  videoNow,
  wait,
} from './app';
import { Fingers } from './fingers';
import { studentLibrary } from './library';

let app: App;
afterEach(async () => {
  const { errors } = app;
  await app.close();
  expect(errors).toEqual([]);
});

const card = (page: Page) => page.getByTestId('star-card');
const field = (page: Page) => page.getByLabel('Find a lecture or playlist');
const openSky = async (page: Page) => {
  await page.getByRole('button', { name: 'Universe', exact: true }).click();
  await page.getByTestId('universe').waitFor();
};
const goHome = (page: Page) => page.evaluate(() => (window.location.hash = 'home'));
/** Finds a lecture with the search. After that its star stands in the middle, with its card. */
const find = async (page: Page, words: string) => {
  await field(page).fill(words);
  await page.keyboard.press('Enter');
  await card(page).waitFor();
};
/** The middle of the sky below the search field, where a found star stands. */
const middle = (page: Page): Promise<Point> =>
  page.evaluate(() => {
    const [sky, head, count] = ['.universe', '.universe-head', '.universe-count'].map((name) =>
      document.querySelector(name)!.getBoundingClientRect()
    );
    return [sky.width / 2, (sky.height + Math.max(head.bottom, count.bottom)) / 2];
  });
/** A number for what the sky shows now. Another picture has another number. */
const picture = (page: Page) =>
  page.evaluate(() => {
    const canvas = document.querySelector<HTMLCanvasElement>('.universe > canvas')!;
    const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
    let sum = 0;
    for (let i = 0; i < data.length; i += 4) sum = (Math.imul(sum, 31) + data[i] + 256 * data[i + 1] + 65536 * data[i + 2]) | 0;
    return sum;
  });
/** How many yellow dots the sky has around a point. */
const yellow = (page: Page, [x, y]: Point, size = 26) =>
  page.evaluate(
    ([left, top, side]) => {
      const canvas = document.querySelector<HTMLCanvasElement>('.universe > canvas')!;
      const k = canvas.width / canvas.clientWidth;
      const { data } = canvas.getContext('2d')!.getImageData(left * k, top * k, side * k, side * k);
      let count = 0;
      for (let i = 0; i < data.length; i += 4) if (data[i] > 220 && data[i + 1] > 180 && data[i + 2] < 200) count += 1;
      return count / k / k;
    },
    [x - size / 2, y - size / 2, size]
  );

describe('Knowledge Universe', () => {
  it('opens a lecture with a click on its star, which lights up when the lecture is finished', async () => {
    app = await openApp();
    const { page } = app;
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await addFolder(page);
    await goHome(page);
    await openSky(page);
    await page.getByTestId('universe-legend').getByRole('button', { name: 'Close' }).click();
    await find(page, 'percent');
    expect(await card(page).innerText()).toMatch(/SSC Maths[\s\S]*Lecture 2 of 3[\s\S]*Percent[\s\S]*Not started/);
    // Without the card and the light, the mouse shows a small hint
    await page.keyboard.press('Escape');
    await card(page).waitFor({ state: 'detached' });
    const at = await middle(page);
    expect(await yellow(page, at)).toBeLessThan(20);
    await page.mouse.move(...at);
    await card(page).waitFor();
    expect(await card(page).innerText()).toContain('Click to watch');
    await page.mouse.click(...at);
    await loaded(page);
    await expect.poll(async () => (await videoNow(page)).title, { timeout: 8000 }).toContain('Percent');
    await expect.poll(async () => (await videoNow(page)).playing).toBe(true);

    await page.keyboard.press('x');
    await goHome(page);
    await openSky(page);
    await find(page, 'percent');
    expect(await card(page).innerText()).toContain('Finished');
    await page.keyboard.press('Escape');
    await wait(200);
    expect(await yellow(page, at)).toBeGreaterThan(120);
    // Escape leads back to the cards
    await page.keyboard.press('Escape');
    await page.locator('.playlists').waitFor();
  });

  it('jumps from a moon to the second of a note, and to a page of the notebook that is not saved', async () => {
    app = await openApp();
    const { page } = app;
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await addFolder(page);
    await openLecture(page, 'Ratio');
    await loaded(page);
    await page.evaluate(() => {
      window.lecture()!.pause();
      window.lecture()!.currentTime = 4;
    });
    await wait(300);
    await page.keyboard.press('b');
    await page.getByRole('dialog').getByRole('textbox').first().fill('Ratio trick');
    await page.keyboard.press('Control+Enter');
    await expect.poll(async () => await page.getByRole('dialog').count()).toBe(0);
    await page.evaluate(() => window.lecture()!.pause());
    await openNotebook(page);
    await page.keyboard.type('a : b = 3 : 5');
    await page.getByRole('button', { name: 'Back to the video' }).click();
    await wait(200);

    await goHome(page);
    await openSky(page);
    await find(page, 'ratio');
    const moons = card(page).locator('.star-card-moons button');
    expect((await moons.allInnerTexts()).map((text) => text.replace(/\s+/g, ' ').trim())).toEqual([
      'Ratio trick 0:04',
      'Page 1: a : b = 3 : 5 Notebook',
    ]);
    await moons.first().click();
    await expect.poll(async () => (await videoNow(page)).playing, { timeout: 8000 }).toBe(true);
    expect((await videoNow(page)).time).toBeGreaterThan(3.5);
    expect((await videoNow(page)).time).toBeLessThan(7);

    // The same with a click on the moon itself: it stands somewhere around its star
    await goHome(page);
    await openSky(page);
    await find(page, 'ratio');
    await page.keyboard.press('Escape');
    await card(page).waitFor({ state: 'detached' });
    const [x, y] = await middle(page);
    const looks: Point[] = Array.from({ length: 90 }, (_, i) => [x + 38 * Math.cos((i * Math.PI) / 45), y + 38 * Math.sin((i * Math.PI) / 45)]);
    let page1: Point | null = null;
    for (const look of looks) {
      await page.mouse.move(...look);
      await wait(25);
      if ((await card(page).count()) > 0 && /^\s*notebook page/i.test(await card(page).innerText())) page1 = look;
      if (page1) break;
    }
    expect(page1).not.toBeNull();
    await page.mouse.click(...page1!);
    await page.getByTestId('notebook').waitFor();
    expect(await inkIn(page, '.page', [0, 0], [1440, 900])).toBeGreaterThan(200);
  });

  it('moves, zooms and finds its way back', async () => {
    app = await openApp({ files: [], library: studentLibrary() });
    const { page } = app;
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const rankColor = await page.getByTestId('rank-strip').evaluate((strip) => getComputedStyle(strip).getPropertyValue('--rank').trim());
    await page.keyboard.press('Alt+7');
    await page.getByTestId('universe').waitFor();
    await wait(500);
    expect(await page.locator('.universe-count').innerText()).toMatch(/^\d+\s+of\s+214/);
    const whole = await picture(page);
    await drag(page, [
      [900, 700],
      [600, 500],
    ]);
    await wait(120);
    const pulled = await picture(page);
    expect(pulled).not.toBe(whole);
    await page.mouse.wheel(0, -500);
    await wait(120);
    expect(await picture(page)).not.toBe(pulled);
    await page.getByRole('button', { name: 'Whole sky' }).click();
    await page.mouse.move(5, 300);
    await expect.poll(() => picture(page)).toBe(whole);
    // The list of results: several lectures, a playlist, and nothing
    await field(page).fill('Tenses');
    expect(await page.getByTestId('universe-results').locator('li').count()).toBe(8);
    await field(page).fill('Polity');
    await page.keyboard.press('Enter');
    await wait(150);
    expect(await picture(page)).not.toBe(whole);
    await field(page).fill('chess');
    expect(await page.getByTestId('universe-results').innerText()).toContain('Nothing found');
    // The sun leads to the rank. Only its disc has the colour of the rank
    await page.keyboard.press('Escape');
    await page.keyboard.press('0');
    await wait(200);
    const sun = await page.evaluate((hex) => {
      const canvas = document.querySelector<HTMLCanvasElement>('.universe > canvas')!;
      const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
      const wanted = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
      const found: number[] = [];
      for (let i = 0; i < data.length; i += 4) if (wanted.every((value, k) => data[i + k] === value)) found.push(i / 4);
      const at = found[found.length >> 1];
      return found.length > 40 ? [at % canvas.width, Math.floor(at / canvas.width)] : null;
    }, rankColor);
    expect(sun).not.toBeNull();
    await page.mouse.click(sun![0], sun![1]);
    await page.getByTestId('rank-tab-rank').waitFor();
  });

  it('sends the little traveller over the finished lectures, only while somebody looks, and remembers his new star', async () => {
    app = await openApp();
    const { page } = app;
    await addFolder(page);
    await openLecture(page, 'Ratio');
    await loaded(page);
    const seat = async () => {
      const [playlist] = (await savedLibrary(page))!.playlists;
      const at = playlist.videos.findIndex((video) => video.id === playlist.lastSeenStarId);
      return [at, playlist.lastSeenDone];
    };
    await goHome(page);
    await openSky(page);
    await expect.poll(seat, { timeout: 8000 }).toEqual([0, 0]);

    // The first lecture gets finished. Leaving too early means that he runs again next time
    await page.keyboard.press('Alt+1');
    await page.locator('.stage').waitFor();
    await page.keyboard.press('x');
    await wait(1200);
    expect(await seat()).toEqual([0, 0]);
    await goHome(page);
    await openSky(page);
    await wait(1200);
    await page.getByRole('button', { name: 'Cards', exact: true }).click();
    await wait(1500);
    expect(await seat()).toEqual([0, 0]);
    await openSky(page);
    await wait(900);
    expect(await seat()).toEqual([0, 0]);
    await expect.poll(seat, { timeout: 9000 }).toEqual([1, 1]);

    // Without motion he is there at once, also at the end of the playlist
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.keyboard.press('Alt+1');
    await openLecture(page, 'Percent');
    await wait(300);
    await page.keyboard.press('x');
    await openLecture(page, 'Teacher');
    await wait(300);
    await page.keyboard.press('x');
    await goHome(page);
    await openSky(page);
    await expect.poll(seat, { timeout: 4000 }).toEqual([2, 3]);
  });

  it('leaves the full screen when another page opens, and comes back to the open notebook', async () => {
    app = await openApp();
    const { page } = app;
    await addFolder(page);
    await openNotebook(page);
    await page.keyboard.type('Percent');
    // The Back button of a phone
    await page.evaluate(() => window.history.back());
    await page.locator('.playlists').waitFor();
    await expect.poll(() => page.evaluate(() => [document.fullscreenElement, document.querySelector('.is-full')])).toEqual([null, null]);
    expect(await page.getByTestId('notebook').count()).toBe(0);
    await openSky(page);
    await page.keyboard.press('Alt+1');
    await page.getByTestId('notebook').waitFor();
    await page.locator('.player-frame.is-full').waitFor();
  });

  it('works with fingers: two of them zoom, and a tap shows the lecture first', async () => {
    app = await openApp({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
    const { page, context } = app;
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await addFolder(page);
    await page.evaluate(() => window.lecture()?.pause());
    await goHome(page);
    // The small video of the player would lie over the sky
    await page
      .getByRole('button', { name: 'Close' })
      .first()
      .click({ timeout: 2000 })
      .catch(() => {});
    await openSky(page);
    await page.getByTestId('universe-legend').getByRole('button', { name: 'Close' }).click();
    await find(page, 'teacher');
    await card(page).getByRole('button', { name: 'Close' }).click();
    const [x, y] = await middle(page);
    const fingers = new Fingers(await context.newCDPSession(page));
    await fingers.tap([x, y]);
    await card(page).waitFor();
    const box = (await card(page).boundingBox())!;
    expect(box.y + box.height).toBeGreaterThan(780);
    expect(await card(page).innerText()).toContain('Lecture 3 of 3');
    await card(page).getByRole('button', { name: 'Close' }).click();
    // Two fingers come together: everything gets small, and the star is not under them any more
    const near = await picture(page);
    for (let i = 0; i < 3; i++)
      await fingers.move([
        [
          [x - 150, y],
          [x - 25, y],
        ],
        [
          [x + 150, y],
          [x + 25, y],
        ],
      ]);
    await wait(200);
    expect(await picture(page)).not.toBe(near);
    await fingers.tap([x + 120, y + 200]);
    await wait(200);
    expect(await card(page).count()).toBe(0);
    await find(page, 'teacher');
    await page.getByTestId('star-watch').click();
    await expect.poll(async () => (await videoNow(page)).playing, { timeout: 8000 }).toBe(true);
    expect((await savedVideos(page)).length).toBe(3);
  });

  it('opens when its address comes while the app is still starting', async () => {
    app = await openApp({
      files: [],
      before: () => {
        const look = new MutationObserver(() => {
          if (!document.getElementById('root')?.querySelector('header')) return;
          look.disconnect();
          window.location.hash = 'universe';
        });
        look.observe(document, { childList: true, subtree: true });
      },
    });
    await app.page.getByTestId('universe').waitFor({ timeout: 8000 });
    expect(await app.page.evaluate(() => window.location.hash)).toBe('#universe');
  });

  it('opens when the app has written its own address again before it reads the new one', async () => {
    app = await openApp({ files: [] });
    const { page } = app;
    await page.locator('#root header').first().waitFor();
    // This happens when the library is loaded in the very moment in which a link is opened
    await page.evaluate(() => {
      window.location.hash = 'universe';
      window.history.replaceState(null, '', '#home');
    });
    await page.getByTestId('universe').waitFor({ timeout: 4000 });
    expect(await page.evaluate(() => window.location.hash)).toBe('#universe');
  });

  it('is an invitation as long as the library is empty', async () => {
    app = await openApp({ files: [] });
    const { page } = app;
    await page.evaluate(() => (window.location.hash = 'universe'));
    await page.getByRole('button', { name: 'Add the first playlist' }).click();
    await page.getByRole('dialog', { name: 'Add lectures' }).waitFor();
    // Escape closes the window, not the page below it
    await page.keyboard.press('Escape');
    await page.getByRole('dialog', { name: 'Add lectures' }).waitFor({ state: 'detached' });
    expect(await page.getByTestId('universe').isVisible()).toBe(true);
  });
});
