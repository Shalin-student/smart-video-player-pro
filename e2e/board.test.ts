import type { Page } from 'playwright-core';
import { afterEach, expect, it } from 'vitest';
import type { ImageAction } from '../src/lib/pauseCanvas';
import { addFolder, type App, drag, inkIn, openApp, openLecture, pointOn, savedVideos, videoNow, wait } from './app';

let app: App;
afterEach(async () => {
  const { errors } = app;
  await app.close();
  expect(errors).toEqual([]);
});

/** The teacher stands on the right, the writing on the left. */
const SIR = '05 Sir writes.mp4';
const start = async (device: Parameters<typeof openApp>[0] = {}) => {
  app = await openApp({ files: [SIR, '01 Ratio.mp4'], ...device });
  await addFolder(app.page);
  await openLecture(app.page, 'Sir writes');
  await expect.poll(async () => (await videoNow(app.page)).playing, { timeout: 8000 }).toBe(true);
  return app.page;
};
const goTo = (page: Page, time: number) => page.evaluate((t) => void (window.lecture()!.currentTime = t), time);
const card = (page: Page) => page.getByTestId('board-card');
const cardPicture = (page: Page) =>
  card(page)
    .locator('img')
    .evaluate(async (image: HTMLImageElement) => {
      await image.decode();
      return { width: image.naturalWidth, height: image.naturalHeight, src: image.src };
    });
/** How many dots of a picture are chalk, and how many are the blue shirt of the teacher. */
const coloursOf = (page: Page, src: string) =>
  page.evaluate(async (url) => {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(image, 0, 0);
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const count = { chalk: 0, shirt: 0 };
    for (let i = 0; i < data.length; i += 4) {
      if (Math.min(data[i], data[i + 1], data[i + 2]) > 170) count.chalk += 1;
      if (data[i + 2] > data[i] + 50 && data[i + 2] > data[i + 1] + 30) count.shirt += 1;
    }
    return count;
  }, src);
const PAGE = '[data-testid="page-1"] .sheet';
const pills = (page: Page) => page.getByRole('button', { name: /^Play the video from/ });

it('one click puts only the board into the notebook, and its time leads back to that second', async () => {
  const page = await start();
  await goTo(page, 24);
  await wait(400);
  await page.locator('.stage').hover();
  await page.getByTestId('board-to-notebook').click();
  await card(page).getByText('In your notebook, page 1').waitFor();
  // The video plays on
  expect((await videoNow(page)).playing).toBe(true);
  const picture = await cardPicture(page);
  const colours = await coloursOf(page, picture.src);
  expect(colours.chalk).toBeGreaterThan(200);
  expect(colours.shirt).toBeLessThan(100);

  // With the keyboard, a few seconds later
  await goTo(page, 30);
  await wait(400);
  await page.keyboard.press('s');
  await expect.poll(() => card(page).innerText()).toContain('0:30');
  await card(page).getByRole('button', { name: 'Open', exact: true }).click();
  await page.getByTestId('notebook').waitFor();
  await expect.poll(() => pills(page).count()).toBe(2);
  const at = await pointOn(page, PAGE, 1480);
  expect(await inkIn(page, PAGE, at(760, 80), at(1000, 300))).toBeGreaterThan(20000);
  expect(await inkIn(page, PAGE, at(100, 80), at(600, 800))).toBe(0);

  await goTo(page, 3);
  await pills(page).first().click();
  await expect.poll(async () => Math.floor((await videoNow(page)).time)).toBe(24);
  expect((await videoNow(page)).playing).toBe(true);

  // Notes next to it do not run into the picture, and typing goes on after a click on a time
  await page.keyboard.type('This sentence is much too long for the space in front of the board, so it goes on in the next row');
  await pills(page).nth(1).click();
  await expect.poll(async () => Math.floor((await videoNow(page)).time)).toBe(30);
  await page.keyboard.type(' of the page');
  await page.keyboard.press('Enter');
  await wait(200);
  expect(await inkIn(page, PAGE, at(100, 70), at(700, 200))).toBeGreaterThan(2000);

  // The button in the notebook itself. It stays in the PDF and after the app was closed
  await goTo(page, 34);
  await wait(400);
  await page.getByTestId('tool-board').click();
  await expect.poll(() => page.locator('.page').count()).toBe(2);
  await expect.poll(() => pills(page).count()).toBe(3);
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-notebook').click()]);
  expect(file.suggestedFilename()).toMatch(/\.pdf$/);
  await expect
    .poll(async () => (await savedVideos(page)).find((video) => video.title.includes('Sir'))?.whiteboardPages?.length, { timeout: 5000 })
    .toBe(2);
  const saved = (await savedVideos(page)).find((video) => video.title.includes('Sir'))!;
  const times = saved.whiteboardPages!.flatMap((p) => p.actions.filter((a): a is ImageAction => a.kind === 'image').map((a) => a.moment!.time));
  expect(times.map(Math.floor)).toEqual([24, 30, 34]);
});

it('shows the whole picture, saves a file, and takes the board away again', async () => {
  const page = await start();
  await goTo(page, 24);
  await page.keyboard.press('k');
  await wait(400);
  await page.keyboard.press('s');
  const small = await cardPicture(page);
  await card(page).hover();
  await card(page).getByRole('button', { name: 'Whole picture' }).click();
  await card(page).getByRole('button', { name: 'Only the board' }).waitFor();
  const whole = await cardPicture(page);
  expect(whole.width / whole.height).toBeCloseTo(16 / 9, 1);
  const { shirt } = await coloursOf(page, whole.src);
  expect(shirt).toBeGreaterThan(1000);
  expect((await coloursOf(page, small.src)).shirt).toBeLessThan(shirt / 20);
  const [file] = await Promise.all([page.waitForEvent('download'), card(page).getByRole('button', { name: 'Save as a file' }).click()]);
  expect(file.suggestedFilename()).toMatch(/Sir_writes_0-24\.jpg$/);

  // The same second a second time is not needed
  await page.keyboard.press('s');
  await page.getByText('is in your notebook already').waitFor();
  await card(page).getByRole('button', { name: 'Undo' }).click();
  await card(page).waitFor({ state: 'detached' });
  await page.locator('.stage').hover();
  await page.getByTestId('enter-notebook-mode-btn').click();
  await page.getByTestId('notebook').waitFor();
  await wait(300);
  expect(await pills(page).count()).toBe(0);
  // Shift + S is still only a file
  await page.getByRole('button', { name: 'Back to the video' }).click();
  const [png] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Shift+s')]);
  expect(png.suggestedFilename()).toMatch(/\.png$/);
});

it('takes along what is drawn on the paused video', async () => {
  const page = await start();
  await goTo(page, 24);
  await page.keyboard.press('f');
  await wait(400);
  await page.keyboard.press('k');
  await page.getByRole('toolbar', { name: 'Drawing tools' }).first().waitFor();
  await page.getByTestId('tool-pen').click();
  await wait(250);
  const at = await pointOn(page, '.studio-frame .sheet', 1920);
  await drag(page, [at(1200, 950), at(1300, 1000), at(1400, 950)]);
  await page.keyboard.press('Escape');
  await page.keyboard.press('s');
  await card(page).getByText('In your notebook, page 1').waitFor();
  const { src, width, height } = await cardPicture(page);
  // The yellow line is in it, although it is far away from the writing
  const yellow = await page.evaluate(async (url) => {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(image, 0, 0);
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    let count = 0;
    for (let i = 0; i < data.length; i += 4) if (data[i] > 200 && data[i + 1] > 180 && data[i + 2] < 120) count += 1;
    return count;
  }, src);
  expect(yellow).toBeGreaterThan(60);
  expect(width / height).toBeGreaterThan(0.5);
});

it('works with one tap on a phone', async () => {
  const page = await start({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  await goTo(page, 24);
  await wait(400);
  if ((await page.locator('.phone.is-hidden').count()) > 0) await page.touchscreen.tap(60, 200);
  await page.getByTestId('board-to-notebook').tap();
  await card(page).getByText('In your notebook, page 1').waitFor();
  await card(page).getByRole('button', { name: 'Open', exact: true }).tap();
  await page.getByTestId('notebook').waitFor();
  await wait(700);
  // The page is larger than the screen. It opens where the board is
  const box = (await pills(page).first().boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThan(390);
  await goTo(page, 2);
  await pills(page).first().tap();
  await expect.poll(async () => Math.floor((await videoNow(page)).time)).toBe(24);
  expect(await page.locator('.picture.is-pip-normal').count()).toBe(1);
});

it('gives a YouTube lecture its title picture, with a time that works', async () => {
  app = await openApp();
  const { page, context } = app;
  await context.route(/ytimg\.com/, async (route) => {
    const body = await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = 480;
      canvas.height = 360;
      const ctx = canvas.getContext('2d')!;
      ctx.fillRect(0, 0, 480, 360);
      ctx.fillStyle = '#c02020';
      ctx.fillRect(0, 45, 480, 270);
      return canvas.toDataURL('image/jpeg').split(',')[1];
    });
    await route.fulfill({ contentType: 'image/jpeg', headers: { 'access-control-allow-origin': '*' }, body: Buffer.from(body, 'base64') });
  });
  await addFolder(page);
  await page.locator('.lectures').getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByTestId('import-tab-links').click();
  await page.getByLabel('Links, one in each line').fill('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  await page.getByRole('button', { name: 'Add video' }).click();
  await page.locator('.lecture').nth(3).locator('.lecture-open').click();
  interface FakePlayer {
    getPlayerState: () => number;
    getCurrentTime: () => number;
    seekTo: (time: number) => void;
  }
  const tube = <T>(run: (player: FakePlayer) => T) =>
    page.evaluate(`(${run})(window.youTubePlayer ?? { getPlayerState: () => -1, getCurrentTime: () => 0 })`) as Promise<T>;
  await expect.poll(() => tube((player) => player.getPlayerState()), { timeout: 8000 }).toBe(1);
  await tube((player) => player.seekTo(300));
  await wait(300);
  await page.keyboard.press('s');
  await card(page).getByText('hides its picture from apps').waitFor();
  const { width, height } = await cardPicture(page);
  expect(width / height).toBeCloseTo(16 / 9, 1);
  await card(page).getByRole('button', { name: 'Open', exact: true }).click();
  await tube((player) => player.seekTo(10));
  await pills(page).first().click();
  await expect.poll(() => tube((player) => Math.floor(player.getCurrentTime()))).toBe(300);

  // The browser gives the real picture from the screen, after the student allowed it once
  await page.getByRole('button', { name: 'Back to the video' }).click();
  await page.addStyleTag({ content: '.fake-youtube { position: absolute; inset: 0; width: 100%; height: 100% }' });
  await page.evaluate(() => {
    document.querySelector('.fake-youtube')!.innerHTML =
      '<div style="position:absolute;inset:0;padding:30px 40px;background:#1e4a38;color:#eee;font:44px sans-serif">a : b = 3 : 5<br>a + b = 64<br>x = 8</div>' +
      '<div style="position:absolute;right:40px;bottom:0;width:190px;height:260px;background:#2828a0;border-radius:90px 90px 0 0"></div>';
  });
  await tube((player) => player.seekTo(100));
  await wait(300);
  await page.keyboard.press('s');
  await card(page).getByRole('button', { name: 'Take the real board' }).click();
  await expect.poll(() => card(page).getByRole('button', { name: 'Whole picture' }).count(), { timeout: 8000 }).toBe(1);
  const real = await coloursOf(page, (await cardPicture(page)).src);
  expect(real.chalk).toBeGreaterThan(1000);
  expect(real.shirt).toBe(0);
  // From now on it is one click. The buttons of the player are not on the picture
  await tube((player) => player.seekTo(200));
  await wait(300);
  await page.locator('.stage').hover();
  await page.getByTestId('board-to-notebook').click();
  await expect.poll(() => card(page).innerText()).toContain('3:2');
  await card(page).getByRole('button', { name: 'Whole picture' }).click();
  await card(page).getByRole('button', { name: 'Only the board' }).waitFor();
  const whole = await cardPicture(page);
  expect(whole.width / whole.height).toBeGreaterThan(1.5);
  const yellow = await page.evaluate(async (url) => {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(image, 0, 0);
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    let count = 0;
    for (let i = 0; i < data.length; i += 4) if (data[i] > 200 && data[i + 1] > 180 && data[i + 2] < 110) count += 1;
    return count;
  }, whole.src);
  expect(yellow).toBe(0);
});
