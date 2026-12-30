import type { Page } from 'playwright-core';
import { afterEach, expect, it } from 'vitest';
import type { ImageAction } from '../src/lib/pauseCanvas';
import { addFolder, type App, drag, inkIn, openApp, openLecture, pointOn, savedVideos, videoNow, wait } from './app';
import { Fingers } from './fingers';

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
const goTo = async (page: Page, time: number) => {
  await page.evaluate((t) => void (window.lecture()!.currentTime = t), time);
  await wait(400);
};
const cut = (page: Page) => page.getByTestId('cut');
/** Pulls a box over a part of the picture. All numbers go from 0 to 1. */
const pull = async (page: Page, [left, top, right, bottom]: number[]) => {
  await page.locator('.cut-frame').waitFor();
  await wait(80);
  const box = (await page.locator('.cut-frame').boundingBox())!;
  const x = (part: number) => box.x + part * box.width;
  const y = (part: number) => box.y + part * box.height;
  await page.mouse.move(x(left), y(top));
  await page.mouse.down();
  await page.mouse.move(x((left + right) / 2), y((top + bottom) / 2), { steps: 4 });
  await page.mouse.move(x(right), y(bottom), { steps: 4 });
  await page.mouse.up();
};
const card = (page: Page) => page.getByTestId('cut-card');
const cardPicture = (page: Page) =>
  card(page)
    .locator('img')
    .evaluate(async (image: HTMLImageElement) => {
      await image.decode();
      return { width: image.naturalWidth, height: image.naturalHeight, src: image.src };
    });
/** How many dots of a picture have a colour: chalk, the blue shirt of the teacher, or the yellow of the pen and of the app. */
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
    const count = { chalk: 0, shirt: 0, yellow: 0 };
    for (let i = 0; i < data.length; i += 4) {
      const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
      if (Math.min(r, g, b) > 170) count.chalk += 1;
      if (b > r + 50 && b > g + 30) count.shirt += 1;
      if (r > 200 && g > 180 && b < 120) count.yellow += 1;
    }
    return count;
  }, src);
const PAGE = '[data-testid="page-1"] .sheet';
const pills = (page: Page) => page.getByRole('button', { name: /^Play the video from/ });
const selection = (page: Page) => page.getByTestId('selection');
/** Where the selected picture is, in the units of the page. */
const placeOnPage = async (page: Page) => {
  const box = (await selection(page).boundingBox())!;
  const paper = (await page.locator(PAGE).boundingBox())!;
  const unit = 1480 / paper.width;
  return { x: (box.x - paper.x) * unit, y: (box.y - paper.y) * unit, w: box.width * unit, h: box.height * unit };
};

it('the part that is pulled goes straight into the notebook, and the video plays on', async () => {
  const page = await start();
  await goTo(page, 24);
  await page.locator('.stage').hover();
  await page.getByTestId('cut-button').click();
  await cut(page).waitFor();
  expect((await videoNow(page)).playing).toBe(false);
  // A click without pulling takes nothing
  await page.mouse.click(500, 300);
  await wait(100);
  expect(await cut(page).count()).toBe(1);
  await pull(page, [0.05, 0.08, 0.45, 0.36]);
  await card(page).getByText('In your notebook, page 1').waitFor();
  expect((await videoNow(page)).playing).toBe(true);
  const picture = await cardPicture(page);
  // Exactly the part: 40% of the width and 28% of the height
  expect(picture.width / picture.height).toBeCloseTo((0.4 * 16) / (0.28 * 9), 1);
  const colours = await coloursOf(page, picture.src);
  expect(colours.chalk).toBeGreaterThan(200);
  expect(colours.shirt).toBe(0);

  // With the keyboard, a few seconds later
  await goTo(page, 30);
  await page.keyboard.press('s');
  await pull(page, [0.45, 0.36, 0.05, 0.08]);
  await expect.poll(() => card(page).innerText()).toContain('0:30');
  await card(page).getByRole('button', { name: 'Open', exact: true }).click();
  await page.getByTestId('notebook').waitFor();
  await expect.poll(() => pills(page).count()).toBe(2);
  const at = await pointOn(page, PAGE, 1480);
  expect(await inkIn(page, PAGE, at(760, 80), at(1000, 200))).toBeGreaterThan(10000);
  expect(await inkIn(page, PAGE, at(100, 80), at(600, 800))).toBe(0);

  await goTo(page, 3);
  await pills(page).first().click();
  await expect.poll(async () => Math.floor((await videoNow(page)).time)).toBe(24);
  expect((await videoNow(page)).playing).toBe(true);
  await pills(page).nth(1).click();
  await expect.poll(async () => Math.floor((await videoNow(page)).time)).toBe(30);
});

it('is a picture like any other in the notebook: move it, make it larger, write next to it, save it', async () => {
  const page = await start();
  await goTo(page, 24);
  await page.keyboard.press('s');
  await pull(page, [0.05, 0.08, 0.45, 0.36]);
  await card(page).getByRole('button', { name: 'Open', exact: true }).click();
  // It is selected already, with all its handles
  await selection(page).waitFor();
  expect(await page.locator('.pick-handle').count()).toBe(8);
  const before = await placeOnPage(page);
  const at = await pointOn(page, PAGE, 1480);
  await drag(page, [at(before.x + 200, before.y + 60), at(before.x + 100, before.y + 260), at(before.x, before.y + 360)]);
  const moved = await placeOnPage(page);
  expect(moved.x).toBeCloseTo(before.x - 200, -1);
  expect(moved.y).toBeCloseTo(before.y + 300, -1);
  // At a corner: larger, with the same shape
  await drag(page, [at(moved.x + moved.w, moved.y + moved.h), at(moved.x + moved.w + 80, moved.y + moved.h + 50)]);
  const larger = await placeOnPage(page);
  expect(larger.w).toBeGreaterThan(moved.w + 60);
  expect(larger.w / larger.h).toBeCloseTo(moved.w / moved.h, 1);

  // Typing goes on with the notes, without another click
  await page.keyboard.type('Ratio');
  await wait(100);
  expect(await selection(page).count()).toBe(0);
  await page.keyboard.press('Enter');
  expect(await inkIn(page, PAGE, at(90, 50), at(260, 130))).toBeGreaterThan(300);
  // A click on the picture selects it again, a click on the paper writes there
  await page.mouse.click(...at(larger.x + 150, larger.y + 60));
  await selection(page).waitFor();
  await page.keyboard.press('Control+d');
  await wait(100);
  expect(await pills(page).count()).toBe(2);
  await page.keyboard.press('Delete');
  await wait(100);
  expect(await pills(page).count()).toBe(1);
  await page.mouse.click(...at(200, 700));
  await page.keyboard.type('below');
  await page.keyboard.press('Enter');
  expect(await inkIn(page, PAGE, at(150, 660), at(400, 740))).toBeGreaterThan(300);

  // The button of the notebook: the video comes to the front, and the part goes on this page
  await goTo(page, 34);
  await page.getByTestId('tool-cut').click();
  await cut(page).waitFor();
  expect((await page.locator('.cut-frame').boundingBox())!.width).toBeGreaterThan(900);
  await page.keyboard.type('not a word of it');
  await pull(page, [0.05, 0.08, 0.3, 0.2]);
  await cut(page).waitFor({ state: 'detached' });
  await selection(page).waitFor();
  expect(await pills(page).count()).toBe(2);
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-notebook').click()]);
  expect(file.suggestedFilename()).toMatch(/\.pdf$/);
  const pagesNow = async () => (await savedVideos(page)).find((video) => video.title.includes('Sir'))?.whiteboardPages ?? [];
  await expect.poll(async () => (await pagesNow()).length, { timeout: 5000 }).toBe(1);
  const [{ actions }] = await pagesNow();
  expect(actions.filter((a): a is ImageAction => a.kind === 'image').map((a) => Math.floor(a.moment!.time))).toEqual([24, 34]);
  expect(actions.flatMap((a) => (a.kind === 'text' ? [a.text] : []))).toEqual(['Ratio', 'below']);
});

it('cancels with Escape, takes the whole board with S again, saves a file, and takes it away again', async () => {
  const page = await start();
  await goTo(page, 24);
  await page.keyboard.press('s');
  await cut(page).waitFor();
  await page.keyboard.press('Escape');
  await cut(page).waitFor({ state: 'detached' });
  await expect.poll(async () => (await videoNow(page)).playing).toBe(true);
  expect(await card(page).count()).toBe(0);

  // A paused video stays paused
  await page.keyboard.press('k');
  await page.keyboard.press('s');
  await page.locator('.cut-hint').waitFor();
  await page.keyboard.press('s');
  await card(page).waitFor();
  expect((await videoNow(page)).playing).toBe(false);
  // The board without the teacher
  const colours = await coloursOf(page, (await cardPicture(page)).src);
  expect(colours.chalk).toBeGreaterThan(200);
  expect(colours.shirt).toBeLessThan(100);
  await card(page).hover();
  const [file] = await Promise.all([page.waitForEvent('download'), card(page).getByRole('button', { name: 'Save as a file' }).click()]);
  expect(file.suggestedFilename()).toMatch(/Sir_writes_0-24\.jpg$/);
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
  const line = [at(1200, 950), at(1300, 1000), at(1400, 950)];
  await drag(page, line);
  const sheet = (await page.locator('.studio-frame .sheet').boundingBox())!;
  await page.getByTestId('tool-cut').click();
  await page.locator('.cut-frame').waitFor();
  // Nothing jumps: the still picture lies exactly on the video
  const frame = (await page.locator('.cut-frame').boundingBox())!;
  expect(Math.abs(frame.x - sheet.x) + Math.abs(frame.y - sheet.y) + Math.abs(frame.width - sheet.width)).toBeLessThan(3);
  await pull(page, [0.6, 0.8, 0.75, 0.98]);
  await card(page).getByText('In your notebook, page 1').waitFor();
  expect((await coloursOf(page, (await cardPicture(page)).src)).yellow).toBeGreaterThan(60);
  // The studio is still open, with the drawing
  expect(await page.getByRole('toolbar', { name: 'Drawing tools' }).count()).toBeGreaterThan(0);
  expect((await videoNow(page)).playing).toBe(false);
});

it('works with a finger on a phone', async () => {
  const page = await start({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  await goTo(page, 24);
  if ((await page.locator('.phone.is-hidden').count()) > 0) await page.touchscreen.tap(60, 200);
  await page.getByTestId('cut-button').tap();
  await page.locator('.cut-frame').waitFor();
  const fingers = new Fingers(await app.context.newCDPSession(page));
  const frame = (await page.locator('.cut-frame').boundingBox())!;
  await fingers.move([
    [
      [frame.x + 20, frame.y + 20],
      [frame.x + 180, frame.y + 80],
    ],
  ]);
  await card(page).getByText('In your notebook, page 1').waitFor();
  await card(page).getByRole('button', { name: 'Open', exact: true }).tap();
  await page.getByTestId('notebook').waitFor();
  await wait(700);
  // The page is larger than the screen. It opens where the picture is
  const box = (await pills(page).first().boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThan(390);
  // A finger on the selected picture moves it, a finger on the paper moves the page
  const before = (await selection(page).boundingBox())!;
  const x = before.x + before.width / 2;
  await fingers.move([
    [
      [x, before.y + 40],
      [x, before.y + 140],
    ],
  ]);
  const after = (await selection(page).boundingBox())!;
  expect(after.y - before.y).toBeGreaterThan(80);
  await fingers.move([
    [
      [120, 700],
      [200, 700],
    ],
  ]);
  await expect.poll(async () => (await selection(page).boundingBox())!.x).toBeGreaterThan(after.x + 50);
  await goTo(page, 2);
  await pills(page).first().tap();
  await expect.poll(async () => Math.floor((await videoNow(page)).time)).toBe(24);
  expect(await page.locator('.picture.is-pip-normal').count()).toBe(1);
});

it('asks once for the picture of a YouTube lecture, or takes its title picture', async () => {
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
  await page.getByText('hides its picture from other apps').waitFor();
  await page.getByRole('button', { name: 'Only its title picture' }).click();
  await card(page).getByText('this is its title picture').waitFor();
  const { width, height } = await cardPicture(page);
  expect(width / height).toBeCloseTo(16 / 9, 1);
  await expect.poll(() => tube((player) => player.getPlayerState())).toBe(1);
  await card(page).getByRole('button', { name: 'Open', exact: true }).click();
  await tube((player) => player.seekTo(10));
  await pills(page).first().click();
  await expect.poll(() => tube((player) => Math.floor(player.getCurrentTime()))).toBe(300);

  // A board with a teacher. While it is paused, YouTube shows other videos on it, here in yellow
  await page.getByRole('button', { name: 'Back to the video' }).click();
  await page.addStyleTag({ content: '.fake-youtube { position: absolute; inset: 0; width: 100%; height: 100% }' });
  await page.evaluate(() => {
    document.querySelector('.fake-youtube')!.innerHTML =
      '<div style="position:absolute;inset:0;padding:30px 40px;background:#1e4a38;color:#eee;font:44px sans-serif">a : b = 3 : 5<br>a + b = 64<br>x = 8</div>' +
      '<div style="position:absolute;right:40px;bottom:0;width:190px;height:260px;background:#2828a0;border-radius:90px 90px 0 0"></div>' +
      '<div id="more-videos" style="position:absolute;left:0;top:0;width:100%;height:60%;background:#ffe033"></div>';
    const { youTubePlayer } = window as unknown as { youTubePlayer: { getPlayerState: () => number } };
    setInterval(() => (document.getElementById('more-videos')!.hidden = youTubePlayer.getPlayerState() !== 2), 50);
  });
  await tube((player) => player.seekTo(100));
  await wait(300);
  await page.keyboard.press('s');
  await page.getByRole('button', { name: 'Show the picture' }).click();
  await pull(page, [0.02, 0.03, 0.6, 0.6]);
  await expect.poll(() => card(page).innerText()).toContain('1:40');
  const part = await coloursOf(page, (await cardPicture(page)).src);
  expect(part.chalk).toBeGreaterThan(1000);
  expect(part.shirt + part.yellow).toBe(0);

  // From now on without a question, also for a paused video. The buttons of the player are not on the picture
  await expect.poll(() => tube((player) => player.getPlayerState())).toBe(1);
  await wait(300);
  await page.keyboard.press('k');
  await expect.poll(() => tube((player) => player.getPlayerState())).toBe(2);
  await tube((player) => player.seekTo(200));
  await page.locator('.stage').hover();
  await page.getByTestId('cut-button').click();
  await pull(page, [0.01, 0.01, 0.99, 0.99]);
  await expect.poll(() => card(page).innerText()).toContain('3:20');
  const whole = await coloursOf(page, (await cardPicture(page)).src);
  expect(whole.shirt).toBeGreaterThan(1000);
  expect(whole.yellow).toBe(0);
  expect(await tube((player) => player.getPlayerState())).toBe(2);

  // In the notebook, the small video becomes large for a moment
  await card(page).getByRole('button', { name: 'Open', exact: true }).click();
  await selection(page).waitFor();
  await page.getByTestId('tool-cut').click();
  await page.locator('.cut-frame').waitFor();
  expect(await page.locator('.cut-frame').evaluate((canvas: HTMLCanvasElement) => canvas.width)).toBeGreaterThan(1000);
  await pull(page, [0.02, 0.03, 0.6, 0.6]);
  await cut(page).waitFor({ state: 'detached' });
  await expect.poll(() => pills(page).count()).toBeGreaterThan(1);
  expect(await page.locator('.picture.is-pip').count()).toBe(1);
});
