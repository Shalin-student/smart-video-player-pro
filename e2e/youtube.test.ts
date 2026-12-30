import type { Page } from 'playwright-core';
import { afterEach, expect, it } from 'vitest';
import {
  addFolder,
  type App,
  leaveFullscreen,
  loaded,
  openApp,
  openLecture,
  openSpeedMenu,
  pickSpeed,
  realSpeed,
  savedLibrary,
  videoNow,
  wait,
} from './app';

let app: App;
afterEach(async () => {
  const { errors } = app;
  await app.close();
  expect(errors).toEqual([]);
});

const openLinks = async (page: Page) => {
  await page.locator('.lectures').getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByTestId('import-tab-links').click();
};

interface FakePlayer {
  getPlayerState: () => number;
  getPlaybackRate: () => number;
}
const youTubeNow = (page: Page) =>
  page.evaluate(() => {
    const player = (window as unknown as { youTubePlayer?: FakePlayer }).youTubePlayer;
    return { playing: player?.getPlayerState() === 1, rate: player?.getPlaybackRate() };
  });

it('a YouTube video and a normal lecture play one after the other', async () => {
  app = await openApp();
  const { page } = app;
  await addFolder(page);
  await pickSpeed(page, 1.5);
  await openLinks(page);
  await page.getByLabel('Links, one in each line').fill('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  await page.getByRole('button', { name: 'Add video' }).click();
  await page.locator('.lecture').nth(3).locator('.lecture-open').click();
  await expect.poll(() => youTubeNow(page), { timeout: 8000 }).toEqual({ playing: true, rate: 1.5 });
  // YouTube does not know 4x
  await pickSpeed(page, 2);
  await expect.poll(async () => (await youTubeNow(page)).rate).toBe(2);

  await openLecture(page, 'Teacher');
  await loaded(page);
  await expect.poll(async () => (await videoNow(page)).playing, { timeout: 5000 }).toBe(true);
  expect(await realSpeed(page)).toBeGreaterThan(1.7);
  await page.keyboard.press('k');
  await wait(300);
  expect((await videoNow(page)).playing).toBe(false);
  await page.keyboard.press('k');
  await wait(300);
  expect(await videoNow(page)).toMatchObject({ playing: true, rate: 2 });
});

const LIST = 'PLsscMaths2027abcdefgh';
const maths = (count: number) => ({
  [LIST]: {
    name: 'SSC CGL Maths by Sir',
    videos: Object.fromEntries(
      Array.from({ length: count }, (_, i) => [`maths-vid${String(i + 1).padStart(2, '0')}`, i === 4 ? null : `Class ${i + 1}: Percentage`])
    ),
  },
});
// Not innerText: newer browsers give no text for lectures that are scrolled out of the list
const lectures = (page: Page) => page.locator('.lecture-title').allTextContents();

it('adds a whole YouTube playlist at once, with all titles, and later only the new videos', async () => {
  const lists = maths(12);
  app = await openApp({ youTube: lists });
  const { page } = app;
  await page
    .getByRole('button', { name: /add playlist/i })
    .first()
    .click();
  await page.getByTestId('import-tab-links').click();
  await page.getByLabel('Links, one in each line').fill(`https://www.youtube.com/playlist?list=${LIST}&si=abc`);
  const card = page.getByTestId('youtube-list');
  await card.getByText('SSC CGL Maths by Sir').waitFor();
  // One of them was deleted
  await card.getByText('11 videos').waitFor();
  await card.getByText('1 video left out').waitFor();
  // One is not wanted
  await card.getByLabel('Class 3: Percentage').uncheck();
  await page.getByRole('button', { name: 'Add 10 videos' }).click();
  await expect.poll(() => page.locator('.lecture').count()).toBe(10);
  expect((await lectures(page)).slice(0, 3).join(' | ')).toMatch(/Class 1: Percentage.*Class 2: Percentage.*Class 4: Percentage/);
  await page.getByText('SSC CGL Maths by Sir').first().waitFor();
  await expect
    .poll(async () => (await savedLibrary(page))?.playlists.map((pl) => [pl.name, pl.youtubeList, pl.videos.length]), { timeout: 6000 })
    .toEqual([['SSC CGL Maths by Sir', LIST, 10]]);

  // Sir uploads two more. The same window finds them by itself
  Object.assign(lists[LIST].videos, { 'maths-vid13': 'Class 13: Ratio', 'maths-vid14': 'Class 14: Ratio' });
  await page.evaluate(
    ({ list, ids }) => Object.assign((window as unknown as { youTubeLists: Record<string, string[]> }).youTubeLists, { [list]: ids }),
    { list: LIST, ids: Object.keys(lists[LIST].videos) }
  );
  await page.locator('.lectures').getByRole('button', { name: 'Add', exact: true }).click();
  await card.getByText('3 videos new. The other 10 are here already.').waitFor();
  await card.getByLabel('Class 3: Percentage').uncheck();
  await page.getByRole('button', { name: 'Add 2 videos' }).click();
  await expect.poll(() => page.locator('.lecture').count()).toBe(12);
  expect((await lectures(page)).slice(-2).join(' | ')).toMatch(/Class 13: Ratio.*Class 14: Ratio/);
});

it('asks what is wanted when a link leads to one video of a playlist, and says so when a playlist is private', async () => {
  app = await openApp({ youTube: maths(6) });
  const { page } = app;
  await page
    .getByRole('button', { name: /add playlist/i })
    .first()
    .click();
  await page.getByTestId('import-tab-links').click();
  const links = page.getByLabel('Links, one in each line');
  await links.fill(`https://www.youtube.com/watch?v=maths-vid02&list=${LIST}&index=2`);
  await page.getByRole('button', { name: 'Add 5 videos' }).waitFor();
  await page.getByRole('button', { name: 'Only this video' }).click();
  await page.getByRole('button', { name: 'Add video' }).waitFor();
  await page.getByRole('button', { name: 'Whole playlist' }).click();
  await page.getByRole('button', { name: 'Add 5 videos' }).waitFor();

  // A mix that YouTube makes for one person is no playlist
  await links.fill('https://www.youtube.com/watch?v=maths-vid02&list=RDmaths-vid02&start_radio=1');
  await expect.poll(() => page.getByTestId('youtube-list').count()).toBe(0);
  await page.getByRole('button', { name: 'Add video' }).waitFor();

  await links.fill('https://www.youtube.com/playlist?list=PLprivate00000000000000');
  await page.getByText('This playlist cannot be read').waitFor();
  expect(await page.getByRole('button', { name: 'Add video' }).isDisabled()).toBe(true);
});

it('shows YouTube a large screen, so that it sends its best picture', async () => {
  app = await openApp();
  const { page } = app;
  await addFolder(page);
  await openLinks(page);
  await page.getByLabel('Links, one in each line').fill('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  await page.getByRole('button', { name: 'Add video' }).click();
  const sizes = () =>
    page.evaluate(() => {
      const screen = document.querySelector<HTMLElement>('.youtube-screen')!;
      const [inner, outer] = [screen.getBoundingClientRect(), screen.parentElement!.getBoundingClientRect()];
      // In the middle, and as large as it fits
      const isNear = (a: number, b: number) => Math.abs(a - b) < 1.5;
      const isInPlace =
        isNear(inner.left + inner.right, outer.left + outer.right) &&
        isNear(inner.top + inner.bottom, outer.top + outer.bottom) &&
        (isNear(inner.width, outer.width) || isNear(inner.height, outer.height));
      return { pixels: Math.round(screen.offsetWidth * devicePixelRatio), isInPlace };
    });
  await expect.poll(sizes).toEqual({ pixels: 3840, isInPlace: true });
  // It keeps its size in fullscreen, so the video does not load again
  await page.keyboard.press('f');
  await wait(500);
  expect((await sizes()).pixels).toBe(3840);
  await leaveFullscreen(page);
  await wait(500);
  await openSpeedMenu(page);
  await page.getByRole('switch', { name: 'Stats for nerds' }).click();
  await page.locator('.video-stats').getByText('1080p of 2160p (4K)').waitFor();
  // Somebody with little internet data can switch it off
  await openSpeedMenu(page);
  await page.getByRole('switch', { name: /Best YouTube quality/ }).click();
  await expect.poll(async () => (await sizes()).pixels).toBeLessThan(1400);
  expect((await sizes()).isInPlace).toBe(true);
  await expect.poll(async () => (await savedLibrary(page))?.settings.youTubeSavesData, { timeout: 6000 }).toBe(true);
});
