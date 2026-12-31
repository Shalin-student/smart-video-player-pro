import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import {
  addFolder,
  type App,
  drag,
  inkIn,
  isFullscreen,
  loaded,
  openApp,
  openLecture,
  openNotebook,
  openSpeedMenu,
  openStudio,
  pointOn,
  savedLibrary,
  savedVideos,
  videoNow,
  wait,
} from './app';
import type { PlayerAppState } from '../src/types/player';
import { studentLibrary } from './library';

let app: App;
afterEach(async () => {
  const { errors } = app;
  await app.close();
  expect(errors).toEqual([]);
});

/** The library is saved a moment after a change. */
const SAVED = { timeout: 8000 };

const start = async (options?: Parameters<typeof openApp>[0]) => {
  app = await openApp(options);
  await addFolder(app.page);
  return app.page;
};

describe('notes and flashcards', () => {
  it('a note becomes a card, which comes back on the right day', async () => {
    const page = await start();
    await openLecture(page, 'Teacher');
    await wait(2300);
    await page.keyboard.press('b');
    await page.keyboard.type('Simple interest = P x R x T / 100'); // at once: no letter may get lost
    await page.getByRole('dialog', { name: 'Quick note' }).waitFor();
    await page.keyboard.press('Control+Enter');
    await openSpeedMenu(page);
    await page.getByRole('button', { name: 'Notes' }).click();
    const tools = page.getByRole('complementary', { name: 'Study tools' });
    await tools.getByText('Simple interest = P x R x T / 100').waitFor();

    await tools.getByRole('button', { name: 'Make a flashcard' }).click();
    const card = page.getByRole('dialog', { name: 'New flashcard' });
    await card.getByLabel('Question').fill('Formula of simple interest?');
    await card.getByLabel('Answer').fill('P x R x T / 100');
    await card.getByRole('button', { name: 'Save card' }).click();

    await page.keyboard.press('Alt+2');
    await page.getByRole('button', { name: 'Open menu' }).click();
    await page.getByRole('dialog', { name: 'Menu' }).getByRole('button', { name: 'Flashcards' }).click();
    const cards = page.getByTestId('flashcards');
    await cards.getByText('Formula of simple interest?').waitFor();
    expect(await cards.getByText('P x R x T / 100').count()).toBe(0);
    await page.keyboard.press(' ');
    await cards.getByText('P x R x T / 100').waitFor();
    // Not known: it comes again in this round. Then it is known and comes back tomorrow
    await page.keyboard.press('1');
    await page.keyboard.press(' ');
    await page.keyboard.press('3');
    await cards.getByText('All cards are done for now').waitFor();
    await cards.getByRole('tab', { name: 'All cards (1)' }).click();
    expect(await cards.innerText()).toMatch(/again on/);
  });

  it.each([1440, 900])('the window for a note lies over the study tools on a screen of %i pixels', async (width) => {
    const page = await start({ viewport: { width, height: 800 } });
    await openSpeedMenu(page);
    await page.getByRole('button', { name: 'Notes' }).click();
    await page.getByRole('complementary', { name: 'Study tools' }).waitFor();
    await page.keyboard.press('b');
    const note = page.getByRole('dialog', { name: 'Quick note' });
    await page.keyboard.type('Over everything');
    await note.getByRole('button', { name: /^Save/ }).click({ timeout: 4000 }); // Only works when nothing lies on it
    await page.getByRole('complementary', { name: 'Study tools' }).getByText('Over everything').waitFor();
  });
});

it('the planner spreads a playlist over the study days and shows what is done', async () => {
  const page = await start();
  await page.keyboard.press('Alt+4');
  await page.getByRole('heading', { name: 'Study plan' }).waitFor();
  await page.getByLabel('Lectures a day').fill('2');
  await page.getByRole('button', { name: 'Add to my plan' }).click();
  const today = page.getByRole('region', { name: 'Lectures of this day' });
  expect(await today.getByRole('article').count()).toBe(2);
  expect(await page.locator('.plan-facts').innerText()).toContain('Today: 0 of 2 done');
  await today.getByRole('button', { name: 'Finished', exact: true }).first().click();
  expect(await page.locator('.plan-facts').innerText()).toContain('Today: 1 of 2 done');
  await expect.poll(async () => (await savedVideos(page)).filter((video) => video.completed).length, SAVED).toBe(1);
  // "Watch" opens the lecture and plays it
  await today.getByRole('button', { name: 'Watch' }).last().click();
  await loaded(page);
  await wait(400);
  expect(await videoNow(page)).toMatchObject({ title: '02 Percent', playing: true });
});

describe('nothing gets lost', () => {
  it('a removed lecture comes back with its progress', async () => {
    const page = await start();
    await openLecture(page, 'Teacher');
    await wait(6200);
    await page.keyboard.press('k');
    await wait(600);
    await openLecture(page, 'Ratio');
    await page.locator('.lectures').getByText('Teacher', { exact: true }).hover();
    await page.getByRole('button', { name: 'Remove Teacher' }).click();
    await expect.poll(async () => (await savedVideos(page)).length, SAVED).toBe(2);
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect.poll(async () => (await savedVideos(page)).length, SAVED).toBe(3);
    await openLecture(page, 'Teacher');
    await loaded(page);
    await wait(300);
    expect((await videoNow(page)).time).toBeGreaterThan(4);
  });

  it('a playlist is deleted only after a yes, and only with its own notes and cards', async () => {
    const before = studentLibrary();
    const other = before.playlists[1];
    const [note] = before.bookmarks;
    before.bookmarks.push({ ...note, id: 'b-english', playlistId: other.id, videoId: other.videos[0].id, note: 'Keep me' });
    app = await openApp({ library: before });
    const { page } = app;
    const ask = page.getByRole('dialog', { name: 'Delete this playlist?' });
    const trash = page.getByRole('button', { name: `Delete: ${before.playlists[0].name}` });
    const cards = page.locator('article.playlist');

    await trash.click();
    await ask.getByText('This removes 86 lectures, 11 notes and 14 flashcards from the app.').waitFor();
    await page.keyboard.press('Enter'); // the button with the focus is Cancel
    await ask.waitFor({ state: 'detached' });
    expect(await cards.count()).toBe(5);

    await trash.click();
    await ask.getByRole('button', { name: 'Delete playlist' }).click();
    await ask.waitFor({ state: 'detached' });
    await expect.poll(async () => (await savedLibrary(page))?.playlists.length, SAVED).toBe(4);
    const after = (await savedLibrary(page))!;
    expect(await cards.count()).toBe(4);
    expect(after.playlists.some((p) => p.id === before.playlists[0].id)).toBe(false);
    expect(after.bookmarks.map((b) => b.note)).toEqual(['Keep me']);
    expect(after.flashcards).toEqual([]);
  });

  it('a backup brings the whole library into an empty browser', async () => {
    const before = studentLibrary();
    app = await openApp({ library: before });
    await app.page.keyboard.press('Alt+3');
    const [file] = await Promise.all([app.page.waitForEvent('download'), app.page.getByRole('button', { name: 'Save a backup' }).click()]);
    const text = readFileSync(await file.path(), 'utf8');
    expect(app.errors).toEqual([]);
    await app.close();

    app = await openApp();
    const { page } = app;
    await page.keyboard.press('Alt+3');
    // A file that somebody changed, or that was not copied completely, is refused
    await page
      .getByTestId('backup-file')
      .setInputFiles({ name: 'broken.json', mimeType: 'application/json', buffer: Buffer.from(text.replace('SSC CGL Maths', 'SSC CGL Moths')) });
    await page.locator('.backup .problem').waitFor();
    await page.getByTestId('backup-file').setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(text) });
    const again = page.waitForEvent('load'); // the app starts again, with the library of the backup
    await page.getByRole('dialog', { name: 'Restore this backup?' }).getByRole('button', { name: 'Replace my library' }).click();
    await again;
    await expect.poll(async () => (await savedLibrary(page))?.playlists.length, { timeout: 15_000 }).toBe(before.playlists.length);
    const after = (await savedLibrary(page))!;
    expect(after.playlists.map((p) => [p.name, p.videos.length, p.videos.filter((v) => v.completed).length])).toEqual(
      before.playlists.map((p) => [p.name, p.videos.length, p.videos.filter((v) => v.completed).length])
    );
    const times = (state: PlayerAppState) => Object.values(state.dailyStats).map((day) => [day.date, day.seconds, day.videosCompleted]);
    expect(times(after)).toEqual(times(before));
    const { game } = (JSON.parse(text) as { data: PlayerAppState }).data;
    expect(game!.rating).toBeGreaterThan(1200);
    expect(after.game).toMatchObject({ me: game!.me, rating: game!.rating, xp: game!.xp, history: game!.history });
    expect(after.bookmarks.map((b) => b.note)).toEqual(before.bookmarks.map((b) => b.note));
    expect(after.flashcards).toHaveLength(before.flashcards.length);
    expect(after.studyPlan).toHaveLength(before.studyPlan.length);
  });
});

describe('tools on the paused video', () => {
  it('Tab starts a text where the mouse is, and the calculator takes the keys', async () => {
    const page = await start();
    await openStudio(page);
    const at = await pointOn(page, '.studio-frame .sheet', 1920);
    await page.mouse.move(...at(400, 400));
    await page.keyboard.press('Tab');
    await page.keyboard.type('first');
    await page.keyboard.press('Shift+Enter');
    await page.keyboard.type('second');
    await page.keyboard.press('Enter');
    await wait(200);
    expect(await page.getByTestId('typing-field').count()).toBe(0);
    expect(await page.getByTestId('selection').count()).toBe(0);
    const row = [at(395, 350), at(620, 398)] as const;
    expect(
      (await inkIn(page, '.studio-frame .sheet', ...row)) + (await inkIn(page, '.studio-frame .sheet', at(395, 400), at(620, 480)))
    ).toBeGreaterThan(600);

    const { time } = await videoNow(page);
    await page.getByTestId('tool-calculator').click();
    await page.keyboard.type('200+10%');
    await page.keyboard.press('Enter');
    expect(await page.getByTestId('calculator-sum').innerText()).toBe('220');
    await page.keyboard.press('Backspace');
    await page.keyboard.type('*3');
    await page.keyboard.press('Enter');
    expect(await page.getByTestId('calculator-sum').innerText()).toBe('66');
    await page.keyboard.press('Escape');
    expect(await page.getByTestId('calculator').count()).toBe(0);
    expect(await videoNow(page)).toMatchObject({ time, playing: false });
  });

  it('Escape keeps a text that was typed, and only the cross throws it away', async () => {
    const page = await start();
    await openStudio(page);
    const SHEET = '.studio-frame .sheet';
    const ink = async () => {
      await wait(300);
      const at = await pointOn(page, SHEET, 1920);
      return inkIn(page, SHEET, at(0, 0), at(1920, 1080));
    };
    const write = async () => {
      await page.locator('.stage').hover({ position: { x: 300, y: 400 } });
      await page.keyboard.press('Tab');
      await page.keyboard.type('Keep me');
    };
    expect(await ink()).toBe(0);
    await write();
    await page.keyboard.press('Escape');
    const kept = await ink();
    expect(kept).toBeGreaterThan(200);
    await write();
    await page.getByRole('button', { name: 'Throw this text away' }).click();
    expect(Math.abs((await ink()) - kept)).toBeLessThan(kept / 10);
  });

  it('a selected drawing moves, grows at its corners and is deleted', async () => {
    const page = await start();
    await openStudio(page);
    const SHEET = '.studio-frame .sheet';
    await page.getByTestId('shape-rect').first().click();
    await wait(250);
    const at = await pointOn(page, SHEET, 1920);
    await drag(page, [at(300, 300), at(600, 500)]);
    await page.getByTestId('tool-select').click();
    await drag(page, [at(250, 250), at(700, 600)]);
    await page.getByTestId('selection').waitFor();
    await drag(page, [at(450, 400), at(1050, 400)]);
    await wait(150);
    expect(await inkIn(page, SHEET, at(280, 280), at(620, 520))).toBe(0);
    expect(await inkIn(page, SHEET, at(880, 280), at(1220, 520))).toBeGreaterThan(500);
    await drag(page, [at(1200, 500), at(1500, 700)]);
    await wait(150);
    expect(await inkIn(page, SHEET, at(1400, 480), at(1530, 720))).toBeGreaterThan(100);
    await page.keyboard.press('Delete');
    await wait(150);
    expect(await inkIn(page, SHEET, at(100, 200), at(1800, 900))).toBe(0);
  });
});

it('the small video in the notebook: smaller, larger, close pauses, and back to the video plays', async () => {
  const page = await start();
  await openLecture(page, 'Teacher');
  await wait(700);
  await openNotebook(page);
  const pip = page.getByTestId('nb-corner-pip');
  const size = async () => (await pip.boundingBox())!;
  await page.keyboard.press('Escape');
  const normal = await size();
  await pip.hover();
  for (const playing of [false, true]) {
    await page.getByTestId('nb-pip-play-pause').click();
    await wait(300);
    expect((await videoNow(page)).playing).toBe(playing);
  }
  await page.getByTestId('nb-pip-maximize').click();
  await wait(350);
  expect((await size()).width).toBeGreaterThan(normal.width * 1.2);
  await page.getByTestId('nb-pip-minimize').click();
  await wait(350);
  expect((await size()).height).toBeLessThan(80);
  await page.getByTestId('nb-pip-maximize').click();
  await wait(350);

  const { x, y } = await size();
  await drag(page, [
    [x + 90, y + 12],
    [x - 210, y - 188],
  ]);
  await wait(200);
  expect(Math.round((await size()).x - x)).toBe(-300);
  await pip.hover();
  await page.getByTestId('nb-pip-close').click();
  await wait(300);
  expect(await pip.count()).toBe(0);
  expect((await videoNow(page)).playing).toBe(false);
  await page.getByTestId('ribbon-lead').click();
  await wait(700);
  expect(await page.getByTestId('notebook').count()).toBe(0);
  expect((await videoNow(page)).playing).toBe(true);
  expect(await isFullscreen(page)).toBe(true);
});
