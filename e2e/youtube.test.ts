import type { Page } from 'playwright-core';
import { afterEach, expect, it } from 'vitest';
import { addFolder, type App, loaded, openApp, openLecture, pickSpeed, realSpeed, videoNow, wait } from './app';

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
