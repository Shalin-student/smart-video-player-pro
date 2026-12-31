import { fileURLToPath } from 'node:url';
import type { Page } from 'playwright-core';
import { afterEach, describe, expect, inject, it } from 'vitest';
import {
  addFolder,
  type App,
  drag,
  expectRoomFor,
  inkIn,
  isFullscreen,
  leaveFullscreen,
  openApp,
  openLecture,
  openNotebook,
  openStudio,
  pictureBox,
  pointOn,
  savedLibrary,
  savedVideos,
  videoNow,
  wait,
} from './app';

let app: App;
afterEach(async () => {
  const { errors } = app;
  await app.close();
  expect(errors).toEqual([]);
});

const start = async () => {
  app = await openApp();
  await addFolder(app.page);
  return app.page;
};
const PICTURE = '.studio-frame .sheet';
const PAGE = '[data-testid="page-1"] .sheet';

describe('Pause Studio', () => {
  it('opens without a tool: a click on the picture plays on', async () => {
    const page = await start();
    await openStudio(page);
    expect(await page.locator('.ribbon [aria-pressed="true"]').count()).toBe(1); // only the colour
    const at = await pointOn(page, PICTURE, 1920);
    await page.mouse.click(...at(900, 700));
    await wait(700);
    expect((await videoNow(page)).playing).toBe(true);
  });

  it('draws, fills and writes, and asks before anything gets lost', async () => {
    const page = await start();
    await openStudio(page);
    await page.getByTestId('tool-pen').click();
    await wait(250);
    let at = await pointOn(page, PICTURE, 1920);
    await drag(page, [at(300, 300), at(600, 500), at(900, 300)]);
    expect(await inkIn(page, PICTURE, at(280, 280), at(920, 520))).toBeGreaterThan(500);

    await page.getByTestId('shape-rect').first().click();
    await drag(page, [at(1100, 300), at(1500, 600)]);
    const middle = [at(1250, 400), at(1300, 450)] as const;
    expect(await inkIn(page, PICTURE, ...middle)).toBe(0);
    await page.getByTestId('tool-fill').click();
    await page.mouse.click(...at(1300, 450));
    await wait(100);
    expect(await inkIn(page, PICTURE, ...middle)).toBeGreaterThan(100);

    // Letters that are shortcuts of the player are only letters here
    await page.getByTestId('tool-text').click();
    await page.mouse.click(...at(300, 800));
    await page.keyboard.type('k m f = 3 : 5');
    await page.keyboard.press('Enter');
    await wait(200);
    expect(await page.getByTestId('typing-field').count()).toBe(0);
    expect(await isFullscreen(page)).toBe(true);
    expect((await videoNow(page)).playing).toBe(false);
    at = await pointOn(page, PICTURE, 1920);
    expect(await inkIn(page, PICTURE, at(290, 760), at(560, 830))).toBeGreaterThan(500);

    const question = page.getByTestId('studio-save');
    await page.getByRole('button', { name: 'Play', exact: true }).first().click();
    await question.waitFor();
    await wait(100);
    await page.keyboard.press('Escape'); // the window has the focus, also after a click with the mouse
    await question.waitFor({ state: 'detached' });
    expect((await videoNow(page)).playing).toBe(false);
    await page.keyboard.press(' ');
    await question.waitFor();
    await page.getByRole('button', { name: 'Save and play' }).click();
    await wait(900);
    expect((await videoNow(page)).playing).toBe(true);
    await page.keyboard.press('k');
    await expect.poll(() => page.getByTestId('tool-pdf').textContent()).toContain('1');
  });

  const line = async (page: Page) => {
    await page.getByTestId('tool-pen').click();
    await wait(250);
    const at = await pointOn(page, PICTURE, 1920);
    await drag(page, [at(300, 300), at(600, 500), at(900, 300)]);
  };
  const inkOf = async (page: Page) => {
    const at = await pointOn(page, PICTURE, 1920);
    return inkIn(page, PICTURE, at(280, 280), at(920, 520));
  };
  const pdfPages = async (page: Page) => {
    const { pdfQueue = [], playlists = [] } = (await savedLibrary(page)) ?? {};
    return pdfQueue.map(({ videoId }) => playlists.flatMap(({ videos }) => videos).find(({ id }) => id === videoId)?.title);
  };

  it.runIf(inject('fullscreen'))('keeps a drawing on the screen when Esc ends the fullscreen of the browser, and the next Esc saves it', async () => {
    const page = await start();
    await openStudio(page);
    await line(page);
    // The browser takes this key for itself, and the page does not hear of it
    await page.evaluate(() => document.exitFullscreen());
    await expect.poll(() => page.evaluate(() => document.fullscreenElement === null)).toBe(true);
    await wait(400);
    expect(await page.locator('.player-frame.is-full').count()).toBe(1);
    expect(await inkOf(page)).toBeGreaterThan(500);
    expect(await pdfPages(page)).toEqual([]);
    await page.keyboard.press('Escape');
    await expect.poll(() => page.locator('.player-frame.is-full').count()).toBe(0);
    await expect.poll(() => pdfPages(page)).toEqual(['01 Ratio']);
    // Without a drawing, Esc only leaves
    await openStudio(page);
    expect(await inkOf(page)).toBe(0);
    await page.evaluate(() => document.exitFullscreen());
    await expect.poll(() => page.locator('.player-frame.is-full').count()).toBe(0);
    expect(await pdfPages(page)).toEqual(['01 Ratio']);
  });

  it.each<[string, (page: Page) => Promise<unknown>]>([
    ['the button that leaves the fullscreen', (page) => page.getByTestId('fullscreen-button').click()],
    ['a key of the headphones', (page) => page.evaluate(() => window.lecture()!.play())],
    ['the next lecture', (page) => page.getByTestId('next-button').click()],
    ['the Back button of the browser', (page) => page.goBack()],
  ])('saves a drawing when the pause ends with %s', async (_way, end) => {
    const page = await start();
    await openStudio(page);
    await line(page);
    await page.getByTestId('tool-pen').click(); // the pen is put away, and the buttons of the player are there again
    await page.mouse.move(700, 600);
    await end(page);
    await expect.poll(() => pdfPages(page)).toEqual(['01 Ratio']);
  });

  it.each([
    ['16:9', '01 Ratio.mp4'],
    ['4:3', '04 Old board.mp4'],
  ])('draws exactly on the picture of a %s lecture, which is never cut off', async (_shape, file) => {
    app = await openApp({ files: [file], viewport: { width: 1536, height: 864 } });
    const { page } = app;
    await addFolder(page);
    const inside = async (outer: string) => {
      const [picture, box] = [await pictureBox(page), (await page.locator(outer).first().boundingBox())!];
      expect(picture.y).toBeGreaterThanOrEqual(box.y - 1);
      expect(picture.y + picture.height).toBeLessThanOrEqual(box.y + box.height + 1);
      return picture;
    };
    await inside('.stage');
    await openStudio(page);
    const check = async () => {
      const picture = await inside('.studio-view');
      const sheet = (await page.locator(PICTURE).boundingBox())!;
      for (const side of ['x', 'y', 'width', 'height'] as const) expect(Math.abs(sheet[side] - picture[side])).toBeLessThan(1.5);
    };
    await check();
    await page.getByTestId('tool-pen').click();
    await wait(350);
    await check();
    await page.getByTestId('tool-notes').click();
    await wait(450);
    await check();
  });

  it('makes copies while Space is held, and Undo takes them back', async () => {
    const page = await start();
    await openStudio(page);
    await page.getByTestId('shape-rect').first().click();
    await wait(250);
    const at = await pointOn(page, PICTURE, 1920);
    await drag(page, [at(200, 300), at(500, 500)]);
    const copy = [at(1000, 260), at(1420, 540)] as const;
    await page.mouse.move(...at(200, 400));
    await page.keyboard.down(' ');
    await wait(400);
    await drag(page, [at(200, 400), at(1050, 400)]);
    await page.keyboard.up(' ');
    await wait(150);
    expect(await inkIn(page, PICTURE, ...copy)).toBeGreaterThan(500);
    expect(await inkIn(page, PICTURE, at(190, 290), at(510, 510))).toBeGreaterThan(500);
    await page.keyboard.press('Control+z');
    await wait(150);
    expect(await inkIn(page, PICTURE, ...copy)).toBe(0);
    expect((await videoNow(page)).playing).toBe(false);
  });

  it('has a place for every tool, however wide the window is', async () => {
    const page = await start();
    await openStudio(page);
    await line(page);
    // With a drawing on it, the player goes on filling the window
    if (inject('fullscreen')) await page.evaluate(() => document.exitFullscreen());
    await wait(300);
    await expectRoomFor(page, '.ribbon-bar');
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.keyboard.press('Escape');
    await openNotebook(page);
    if (inject('fullscreen')) await page.evaluate(() => document.exitFullscreen());
    await wait(300);
    await expectRoomFor(page, '.ribbon-bar');
  });

  it('collects whole pictures for the PDF of the lecture', async () => {
    const page = await start();
    await openStudio(page);
    await page.getByTestId('tool-camera').click();
    await expect.poll(() => page.getByTestId('tool-pdf').textContent()).toContain('1');
    const [file] = await Promise.all([page.waitForEvent('download'), page.getByTestId('tool-pdf').click()]);
    expect(file.suggestedFilename()).toMatch(/\.pdf$/);
  });
});

describe('Notebook', () => {
  it('is typed in like paper, and is saved only with the PDF', async () => {
    const page = await start();
    await openNotebook(page);
    const at = await pointOn(page, PAGE, 1480);
    await page.mouse.click(...at(120, 100));
    await page.keyboard.type('Ratio and k, m, f');
    await page.keyboard.press('Enter');
    await page.keyboard.type('a : b = c : d');
    await page.keyboard.press('Enter');
    await page.keyboard.type('mistake');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Backspace'); // from the empty row back into the one above
    await page.keyboard.press('Control+a');
    await page.keyboard.type('Third row');
    await page.getByTestId('tool-pen').click();
    await drag(page, [at(200, 500), at(500, 600), at(800, 500)]);
    await wait(150);
    expect(await inkIn(page, PAGE, at(190, 490), at(810, 610))).toBeGreaterThan(500);
    await wait(1200);
    expect((await savedVideos(page))[0].whiteboardPages ?? []).toEqual([]);

    await page.mouse.move(...at(700, 900));
    await page.mouse.move(720, 890);
    const [file] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-notebook').click()]);
    expect(file.suggestedFilename()).toMatch(/Notebook.*\.pdf$/);
    await expect.poll(async () => (await savedVideos(page))[0].whiteboardPages?.length, { timeout: 8000 }).toBe(1);
    const { actions } = (await savedVideos(page))[0].whiteboardPages![0];
    const texts = actions.filter((action) => action.kind === 'text');
    expect(texts.map((text) => text.text)).toEqual(['Ratio and k, m, f', 'a : b = c : d', 'Third row']);
    // One row of the paper is 42 high
    expect(texts[1].y - texts[0].y).toBeCloseTo(42, 1);
    expect(texts[2].y - texts[1].y).toBeCloseTo(42, 1);
    expect(actions.some((action) => action.kind === 'pen')).toBe(true);
  });

  it('keeps a draft when another lecture is opened', async () => {
    const page = await start();
    await openNotebook(page);
    await page.keyboard.type('Only a draft');
    await page.getByTestId('ribbon-lead').click();
    await wait(700);
    expect((await videoNow(page)).playing).toBe(true);
    await leaveFullscreen(page);
    await openLecture(page, 'Percent');
    await wait(500);
    await openNotebook(page);
    expect(await inkIn(page, PAGE, ...(await corner(page)))).toBe(0);
    await page.getByTestId('ribbon-lead').click();
    await wait(400);
    await leaveFullscreen(page);
    await openLecture(page, 'Ratio');
    await wait(500);
    await openNotebook(page);
    expect(await inkIn(page, PAGE, ...(await corner(page)))).toBeGreaterThan(300);
  });

  it('grows when the student scrolls on, and long text goes on on the next page', async () => {
    const page = await start();
    await openNotebook(page);
    const at = await pointOn(page, PAGE, 1480);
    await page.mouse.click(...at(120, 690));
    await page.keyboard.insertText(Array.from({ length: 9 }, (_, i) => `row ${i + 1}`).join('\n'));
    await page.keyboard.press('Enter');
    await wait(500);
    expect(await page.locator('.page').count()).toBe(2);
    await page.mouse.move(700, 500);
    // One swing with the wheel is one page, and two empty pages at the end are enough
    for (const pages of [3, 4, 4]) {
      for (let i = 0; i < 12; i++) {
        await page.mouse.wheel(0, 500);
        await wait(50);
      }
      await wait(800);
      expect(await page.locator('.page').count()).toBe(pages);
    }
    await page.getByRole('button', { name: 'Page 1' }).first().click();
    await wait(300);
    expect(await page.getByTestId('desk').evaluate((el) => el.scrollTop)).toBe(0);
  });

  it('takes pictures from files and the clipboard without closing', async () => {
    const page = await start();
    await openNotebook(page);
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByTestId('tool-image').click()]);
    await chooser.setFiles(fileURLToPath(new URL('../public/icon-512.png', import.meta.url)));
    await page.getByTestId('selection').waitFor();
    expect(await page.getByTestId('notebook').count()).toBe(1);

    // Copy, paste, and then the file again as if it came from another program
    await page.keyboard.press('Control+c');
    await page.keyboard.press('Control+v');
    await wait(200);
    await page.evaluate(async () => {
      const data = new DataTransfer();
      const picture = document.createElement('canvas');
      picture.width = picture.height = 40;
      picture.getContext('2d')!.fillRect(0, 0, 40, 40);
      const blob = await new Promise<Blob>((done) => picture.toBlob((b) => done(b!), 'image/png'));
      data.items.add(new File([blob], 'screenshot.png', { type: 'image/png' }));
      document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
    });
    await wait(400);
    await page.mouse.move(720, 895);
    await Promise.all([page.waitForEvent('download'), page.getByTestId('export-notebook').click()]);
    await expect
      .poll(async () => (await savedVideos(page))[0].whiteboardPages?.[0].actions.map((a) => a.kind), { timeout: 8000 })
      .toEqual(['image', 'image', 'image']);
  });
});

/** The place where typing starts on a new page. */
async function corner(page: Parameters<typeof pointOn>[0]): Promise<[[number, number], [number, number]]> {
  await page.keyboard.press('Escape');
  await wait(150);
  const at = await pointOn(page, PAGE, 1480);
  return [at(80, 66), at(500, 108)];
}
