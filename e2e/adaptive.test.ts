import { afterEach, expect, it } from 'vitest';
import { addFolder, type App, openApp, openLecture, openSpeedMenu, pickSpeed, recordSpeed, videoNow, wait } from './app';

let app: App;
afterEach(async () => {
  const { errors } = app;
  await app.close();
  expect(errors).toEqual([]);
});

/** "03 Teacher.mp4": normal talk until 8 s, writing until 20 s, fast talk until 38 s, writing until the end. */
it('Smart Adaptive slows down for fast talk and hurries through silence', async () => {
  app = await openApp();
  const { page } = app;
  await addFolder(page);
  await pickSpeed(page, 1.25);
  await page.getByTestId('smart-adaptive-toggle').click();
  await openLecture(page, 'Teacher');
  await openSpeedMenu(page);
  await expect.poll(() => page.getByTestId('smart-adaptive-status').textContent(), { timeout: 15_000 }).toBe('Tuned to this teacher');
  await page.keyboard.press('Escape');
  await page.keyboard.press('0');
  const speeds = await recordSpeed(page);
  await expect.poll(async () => (await videoNow(page)).time, { timeout: 45_000, interval: 300 }).toBeGreaterThan(42);
  const seen = await speeds();
  const during = (from: number, to: number) => seen.filter((s) => s.time >= from && s.time < to).map((s) => s.rate);

  expect(Math.max(...during(20.3, 37.5))).toBeLessThanOrEqual(1.1);
  expect(Math.max(...during(9, 19))).toBeGreaterThanOrEqual(1.7);
  const fast = seen.find((s) => s.time > 8 && s.rate >= 1.7)!;
  expect(fast.time).toBeLessThan(10.5);

  // No speed badge over the video while it plays, and the chosen speed comes back
  await wait(300);
  expect(await page.locator('.picture, .osd').filter({ hasText: /×/ }).count()).toBe(0);
  await openSpeedMenu(page);
  await page.getByTestId('smart-adaptive-toggle').click();
  await wait(300);
  expect((await videoNow(page)).rate).toBe(1.25);
});

it('holding Space works on top of Smart Adaptive', async () => {
  app = await openApp();
  const { page } = app;
  await addFolder(page);
  await openLecture(page, 'Teacher');
  await openSpeedMenu(page);
  await page.getByTestId('smart-adaptive-toggle').click();
  await page.keyboard.press('Escape');
  await wait(1500);
  await page.keyboard.down(' ');
  await wait(700);
  expect((await videoNow(page)).rate).toBe(2);
  await page.keyboard.up(' ');
  await wait(300);
  expect((await videoNow(page)).rate).toBeLessThanOrEqual(1.8);
});
