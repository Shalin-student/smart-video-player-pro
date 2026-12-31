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
const box = (page: Page) => page.getByTestId('cut-box');
const capture = (page: Page) => page.getByRole('button', { name: 'Capture' }).click();
/** The pictures of a page of the notebook, as they are in the library after saving. */
const picturesOf = async (page: Page, title: string) => {
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-notebook').click()]);
  expect(file.suggestedFilename()).toMatch(/\.pdf$/);
  const pagesNow = async () => (await savedVideos(page)).find((video) => video.title.includes(title))?.whiteboardPages ?? [];
  await expect.poll(async () => (await pagesNow()).length, { timeout: 6000 }).toBeGreaterThan(0);
  return (await pagesNow()).flatMap(({ actions }) => actions.filter((a): a is ImageAction => a.kind === 'image'));
};
const toNotebook = async (page: Page) => {
  await page.locator('.stage').hover();
  await page.getByTestId('enter-notebook-mode-btn').click();
  await page.getByTestId('notebook').waitFor();
};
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

it('captures the box without a word, and the notebook has everything when it is opened', async () => {
  const page = await start();
  await goTo(page, 24);
  await page.locator('.stage').hover();
  await page.getByTestId('cut-button').click();
  await cut(page).waitFor();
  expect((await videoNow(page)).playing).toBe(false);
  await pull(page, [0.05, 0.08, 0.35, 0.3]);
  // Two buttons, nothing else
  expect(await page.locator('.cut-bar button').count()).toBe(2);
  // The box can be changed at its handles, and moved
  const frame = (await page.locator('.cut-frame').boundingBox())!;
  const boxNow = async () => {
    const now = (await box(page).boundingBox())!;
    return [now.x - frame.x, now.y - frame.y, now.width, now.height].map((n, i) => n / (i % 2 ? frame.height : frame.width));
  };
  const pullGrip = async (grip: string, dx: number, dy: number) => {
    const at = (await page.locator(`[data-grip="${grip}"]`).boundingBox())!;
    const from: [number, number] = [at.x + at.width / 2, at.y + at.height / 2];
    await drag(page, [from, [from[0] + dx * frame.width, from[1] + dy * frame.height]]);
  };
  const near = (now: number[], wanted: number[]) => now.forEach((value, i) => expect(Math.abs(value - wanted[i])).toBeLessThan(0.006));
  near(await boxNow(), [0.05, 0.08, 0.3, 0.22]);
  await pullGrip('se', 0.1, 0.06);
  await pullGrip('n', 0.2, 0.02);
  near(await boxNow(), [0.05, 0.1, 0.4, 0.26]);
  await drag(page, [
    [frame.x + 0.2 * frame.width, frame.y + 0.2 * frame.height],
    [frame.x + 0.21 * frame.width, frame.y + 0.18 * frame.height],
  ]);
  near(await boxNow(), [0.06, 0.08, 0.4, 0.26]);
  await capture(page);
  await cut(page).waitFor({ state: 'detached' });
  await expect.poll(async () => (await videoNow(page)).playing).toBe(true);

  // With the keyboard, a few seconds later. Nothing is said about it, and no file is saved
  let files = 0;
  page.on('download', () => (files += 1));
  await goTo(page, 30);
  await page.keyboard.press('s');
  await pull(page, [0.45, 0.36, 0.05, 0.08]);
  await page.keyboard.press('Enter');
  await wait(600);
  expect(await page.locator('.osd, .toast-item').count()).toBe(0);
  expect(files).toBe(0);

  await toNotebook(page);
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

  // Exactly the parts, with chalk and without the teacher
  const pictures = await picturesOf(page, 'Sir');
  expect(pictures.map((picture) => Math.floor(picture.moment!.time))).toEqual([24, 30]);
  expect(pictures[0].w / pictures[0].h).toBeCloseTo((0.4 * 16) / (0.26 * 9), 1);
  const colours = await coloursOf(page, pictures[0].dataUrl);
  expect(colours.chalk).toBeGreaterThan(200);
  expect(colours.shirt).toBe(0);
});

it('is a picture like any other in the notebook: move it, make it larger, write next to it, save it', async () => {
  const page = await start();
  await goTo(page, 24);
  await page.keyboard.press('s');
  await pull(page, [0.05, 0.08, 0.45, 0.36]);
  await capture(page);
  await toNotebook(page);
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
  await capture(page);
  await cut(page).waitFor({ state: 'detached' });
  await selection(page).waitFor();
  expect(await pills(page).count()).toBe(2);
  const pictures = await picturesOf(page, 'Sir');
  expect(pictures.map((picture) => Math.floor(picture.moment!.time))).toEqual([24, 34]);
  const { actions } = (await savedVideos(page)).find((video) => video.title.includes('Sir'))!.whiteboardPages![0];
  expect(actions.flatMap((a) => (a.kind === 'text' ? [a.text] : []))).toEqual(['Ratio', 'below']);
});

it('goes away with Delete and Escape, and puts a box around the whole board with S again', async () => {
  const page = await start();
  await goTo(page, 24);
  await page.keyboard.press('s');
  await pull(page, [0.1, 0.1, 0.4, 0.4]);
  await page.getByRole('button', { name: 'Delete' }).click();
  await cut(page).waitFor({ state: 'detached' });
  await expect.poll(async () => (await videoNow(page)).playing).toBe(true);
  await page.keyboard.press('s');
  await cut(page).waitFor();
  await page.keyboard.press('Escape');
  await cut(page).waitFor({ state: 'detached' });

  // A paused video stays paused
  await page.keyboard.press('k');
  await page.keyboard.press('s');
  await page.locator('.cut-frame').waitFor();
  await page.keyboard.press('s');
  await box(page).waitFor();
  await page.keyboard.press('s');
  await cut(page).waitFor({ state: 'detached' });
  expect((await videoNow(page)).playing).toBe(false);
  await toNotebook(page);
  const pictures = await picturesOf(page, 'Sir');
  expect(pictures).toHaveLength(1);
  // The board without the teacher
  const colours = await coloursOf(page, pictures[0].dataUrl);
  expect(colours.chalk).toBeGreaterThan(200);
  expect(colours.shirt).toBeLessThan(100);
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
  const sheet = (await page.locator('.studio-frame .sheet').boundingBox())!;
  await page.getByTestId('tool-cut').click();
  await page.locator('.cut-frame').waitFor();
  // Nothing jumps: the still picture lies exactly on the video
  const frame = (await page.locator('.cut-frame').boundingBox())!;
  expect(Math.abs(frame.x - sheet.x) + Math.abs(frame.y - sheet.y) + Math.abs(frame.width - sheet.width)).toBeLessThan(3);
  await pull(page, [0.6, 0.8, 0.75, 0.98]);
  await capture(page);
  await cut(page).waitFor({ state: 'detached' });
  // The studio is still open, with the drawing
  expect(await page.getByRole('toolbar', { name: 'Drawing tools' }).count()).toBeGreaterThan(0);
  expect((await videoNow(page)).playing).toBe(false);
  await page.keyboard.press('Escape'); // the pen
  await page.keyboard.press('Escape'); // fullscreen
  await toNotebook(page);
  const [picture] = await picturesOf(page, 'Sir');
  expect((await coloursOf(page, picture.dataUrl)).yellow).toBeGreaterThan(60);
});

it('works with a finger on a phone', async () => {
  const page = await start({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  await goTo(page, 24);
  const showButtons = async () => {
    if ((await page.locator('.phone.is-hidden').count()) > 0) await page.touchscreen.tap(60, 200);
  };
  await showButtons();
  await page.getByTestId('cut-button').tap();
  await page.locator('.cut-frame').waitFor();
  const fingers = new Fingers(await app.context.newCDPSession(page));
  const frame = (await page.locator('.cut-frame').boundingBox())!;
  const move = (from: [number, number], to: [number, number]) => fingers.move([[from, to]]);
  await move([frame.x + 20, frame.y + 20], [frame.x + 120, frame.y + 60]);
  await box(page).waitFor();
  // A corner, although the finger is a bit next to it
  const small = (await box(page).boundingBox())!;
  await move([small.x + small.width + 8, small.y + small.height + 8], [small.x + small.width + 68, small.y + small.height + 28]);
  const large = (await box(page).boundingBox())!;
  expect(large.width - small.width).toBeGreaterThan(50);
  expect(large.x).toBeCloseTo(small.x, 0);
  await wait(100);
  await page.getByRole('button', { name: 'Capture' }).tap();
  await cut(page).waitFor({ state: 'detached' });
  await showButtons();
  await page.getByTestId('enter-notebook-mode-btn').tap();
  await page.getByTestId('notebook').waitFor();
  await wait(700);
  // The page is larger than the screen. It opens where the picture is
  const pill = (await pills(page).first().boundingBox())!;
  expect(pill.x).toBeGreaterThanOrEqual(0);
  expect(pill.x + pill.width).toBeLessThan(390);
  // A finger on the selected picture moves it, a finger on the paper moves the page
  const before = (await selection(page).boundingBox())!;
  const x = before.x + before.width / 2;
  await move([x, before.y + 40], [x, before.y + 140]);
  const after = (await selection(page).boundingBox())!;
  expect(after.y - before.y).toBeGreaterThan(80);
  await move([120, 700], [200, 700]);
  await expect.poll(async () => (await selection(page).boundingBox())!.x).toBeGreaterThan(after.x + 50);
  await goTo(page, 2);
  await pills(page).first().tap();
  await expect.poll(async () => Math.floor((await videoNow(page)).time)).toBe(24);
  expect(await page.locator('.picture.is-pip-normal').count()).toBe(1);
});

it('asks once for the picture of a YouTube lecture, or takes its title picture', async () => {
  // When Chrome shows its bar "This tab is shared", a real window gets lower. One that is only pretended would not
  app = await openApp(process.env.SHOW_BROWSER ? { viewport: null } : {});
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
  await cut(page).waitFor({ state: 'detached' });
  await expect.poll(() => tube((player) => player.getPlayerState())).toBe(1);
  await toNotebook(page);
  await selection(page).waitFor();
  const { w, h } = await placeOnPage(page);
  expect(w / h).toBeCloseTo(16 / 9, 1);
  await tube((player) => player.seekTo(10));
  await pills(page).first().click();
  await expect.poll(() => tube((player) => Math.floor(player.getCurrentTime()))).toBe(300);

  // A board with a teacher. While it is paused, YouTube shows other videos on it, here in yellow
  await page.getByRole('button', { name: 'Back to the video' }).click();
  await page.addStyleTag({ content: '.fake-youtube { position: absolute; inset: 0; width: 100%; height: 100%; container-type: size }' });
  await page.evaluate(() => {
    document.querySelector('.fake-youtube')!.innerHTML =
      '<div style="position:absolute;inset:0;padding:3cqw 4cqw;background:#1e4a38;color:#eee;font:4.4cqw sans-serif">a : b = 3 : 5<br>a + b = 64<br>x = 8</div>' +
      '<div style="position:absolute;right:4cqw;bottom:0;width:18cqw;height:46cqh;background:#2828a0;border-radius:9cqw 9cqw 0 0"></div>' +
      '<div id="more-videos" style="position:absolute;left:0;top:0;width:100%;height:60%;background:#ffe033"></div>';
    const { youTubePlayer } = window as unknown as { youTubePlayer: { getPlayerState: () => number } };
    setInterval(() => (document.getElementById('more-videos')!.hidden = youTubePlayer.getPlayerState() !== 2), 50);
  });
  await tube((player) => player.seekTo(100));
  await wait(300);
  await page.keyboard.press('s');
  await page.getByRole('button', { name: 'Show the picture' }).click();
  await pull(page, [0.02, 0.03, 0.6, 0.6]);
  await capture(page);
  await cut(page).waitFor({ state: 'detached' });

  // From now on without a question, also for a paused video. The buttons of the player are not on the picture
  await expect.poll(() => tube((player) => player.getPlayerState())).toBe(1);
  await wait(300);
  await page.keyboard.press('k');
  await expect.poll(() => tube((player) => player.getPlayerState())).toBe(2);
  await tube((player) => player.seekTo(200));
  await page.locator('.stage').hover();
  await page.getByTestId('cut-button').click();
  await pull(page, [0.01, 0.01, 0.99, 0.99]);
  await capture(page);
  await cut(page).waitFor({ state: 'detached' });
  expect(await tube((player) => player.getPlayerState())).toBe(2);

  // In the notebook, the small video becomes large for a moment
  await toNotebook(page);
  await expect.poll(() => pills(page).count()).toBeGreaterThan(1);
  await page.getByTestId('tool-cut').click();
  await page.locator('.cut-frame').waitFor();
  // As sharp as the screen can show it: a small screen gives a smaller picture
  const [wide, room] = await page.locator('.cut-frame').evaluate((canvas: HTMLCanvasElement) => [canvas.width, window.innerWidth * devicePixelRatio]);
  expect(wide).toBeGreaterThan(room * 0.6);
  await pull(page, [0.02, 0.03, 0.6, 0.6]);
  await capture(page);
  await cut(page).waitFor({ state: 'detached' });
  expect(await page.locator('.picture.is-pip').count()).toBe(1);
  const [, part, whole, large] = await picturesOf(page, 'dQw4w9WgXcQ');
  expect([part, whole].map((picture) => Math.floor(picture.moment!.time))).toEqual([100, 200]);
  for (const picture of [part, large]) {
    const colours = await coloursOf(page, picture.dataUrl);
    expect(colours.chalk).toBeGreaterThan(1000);
    // The edges of letters have colours on some screens
    expect(colours.shirt + colours.yellow).toBeLessThan(40);
  }
  const colours = await coloursOf(page, whole.dataUrl);
  expect(colours.shirt).toBeGreaterThan(1000);
  expect(colours.yellow).toBe(0);
});
