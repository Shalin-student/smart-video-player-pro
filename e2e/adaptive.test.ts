import { afterEach, expect, it } from 'vitest';
import type { Page } from 'playwright-core';
import { addFolder, type App, FILES, openApp, openLecture, openSpeedMenu, pickSpeed, recordSpeed, videoNow, wait } from './app';

let app: App;
afterEach(async () => {
  const { errors } = app;
  await app.close();
  expect(errors).toEqual([]);
});

/** The menu no longer says "Listening ahead". */
const isReady = (page: Page) =>
  expect
    .poll(() => page.getByTestId('smart-adaptive-status').textContent(), { timeout: 15_000 })
    .toMatch(/^(Tuned to|The teacher|Nobody talks|Once more)/);

/** "05 Sir writes.mp4": he talks evenly all the time, looks at the class until 12 s, writes until 26 s, and looks at the class again. */
it('Smart Adaptive is slower while the teacher writes, faster when he looks at the class, and fades in between', async () => {
  app = await openApp({ files: [...FILES, '05 Sir writes.mp4'] });
  const { page } = app;
  await addFolder(page);
  await openSpeedMenu(page);
  await page.getByTestId('smart-adaptive-toggle').click();
  await openLecture(page, 'Sir writes');
  await openSpeedMenu(page);
  await isReady(page);
  await wait(2500);
  await page.keyboard.press('Escape');
  await page.keyboard.press('0');
  const speeds = await recordSpeed(page);
  await expect.poll(async () => (await videoNow(page)).time, { timeout: 45_000, interval: 200 }).toBeGreaterThan(20);
  await openSpeedMenu(page);
  await expect.poll(() => page.getByTestId('smart-adaptive-status').textContent()).toBe('The teacher writes: a little slower');
  await expect.poll(async () => (await videoNow(page)).time, { timeout: 45_000, interval: 200 }).toBeGreaterThan(33);
  await expect.poll(() => page.getByTestId('smart-adaptive-status').textContent()).toBe('The teacher looks at you: faster');
  await expect.poll(async () => (await videoNow(page)).time, { timeout: 45_000, interval: 200 }).toBeGreaterThan(38);
  const seen = await speeds();
  const average = (from: number, to: number) => {
    const part = seen.filter((s) => s.time >= from && s.time < to);
    return part.reduce((sum, s) => sum + s.rate, 0) / part.length;
  };
  const [before, writing, after] = [average(3, 11), average(16, 25), average(31, 38)];
  expect(writing).toBeGreaterThanOrEqual(1);
  expect(writing).toBeLessThan(1.15);
  expect(before).toBeGreaterThan(writing + 0.15);
  expect(after).toBeGreaterThan(writing + 0.15);
  // Ten small steps per second, never a jump
  const jumps = seen.slice(1).filter((s, i) => Math.abs(s.rate - seen[i].rate) > 0.11);
  expect(jumps).toEqual([]);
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
  await isReady(page);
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

/** There, a video stands still for a moment whenever its speed changes. */
it('Smart Adaptive makes a few large changes instead of many small ones in Safari', async () => {
  app = await openApp({ before: () => Object.defineProperty(Navigator.prototype, 'vendor', { get: () => 'Apple Computer, Inc.' }) });
  const { page } = app;
  await addFolder(page);
  await pickSpeed(page, 1.25);
  await page.getByTestId('smart-adaptive-toggle').click();
  await openLecture(page, 'Teacher');
  await openSpeedMenu(page);
  await isReady(page);
  await page.keyboard.press('Escape');
  await page.keyboard.press('0');
  const speeds = await recordSpeed(page);
  await expect.poll(async () => (await videoNow(page)).time, { timeout: 45_000, interval: 300 }).toBeGreaterThan(30);
  const seen = await speeds();
  const at = (time: number) => seen.find((s) => s.time >= time)!.rate;
  expect(at(15)).toBeGreaterThanOrEqual(1.4);
  expect(at(21)).toBeLessThanOrEqual(1.1);
  const changes = seen.slice(1).filter((s, i) => s.rate !== seen[i].rate);
  expect(changes.length).toBeLessThanOrEqual(4);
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
