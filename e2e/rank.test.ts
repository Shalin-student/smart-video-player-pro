import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { mondayOf } from '../src/game/calendar';
import { writeCode } from '../src/game/friends';
import { toLocalDateKey } from '../src/utils/format';
import { addFolder, type App, openApp, openLecture, openSpeedMenu, savedLibrary, videoNow, wait } from './app';
import { studentLibrary } from './library';

let app: App;
afterEach(async () => {
  const { errors } = app;
  await app.close();
  expect(errors).toEqual([]);
});

const game = async () => (await savedLibrary(app.page))?.game;
/** The library is saved a moment after a change. */
const SAVED = { timeout: 8000 };

const withHistory = async (options: Parameters<typeof openApp>[0] = {}) => {
  app = await openApp({ files: [], library: studentLibrary(), ...options });
  const { page } = app;
  await page.getByTestId('cheers').getByRole('button', { name: 'Close' }).click();
  await page.keyboard.press('Alt+6');
  await page.getByTestId('rank-card').waitFor();
  return page;
};
const tab = (name: string) => app.page.getByTestId(`rank-tab-${name}`).click();

describe('rating', () => {
  it('comes from a lecture that was really watched, and is shown between two lectures', async () => {
    app = await openApp();
    const { page } = app;
    await addFolder(page);
    expect((await game())?.rating ?? 700).toBe(700);
    // Everything that ever comes up over the player
    await page.evaluate(() => {
      const seen: boolean[] = [];
      Object.assign(window, { seen });
      setInterval(() => {
        const el = window.lecture();
        if (el && !el.paused && document.querySelector('.cheers')) seen.push(true);
      }, 50);
    });
    await openLecture(page, 'Ratio');
    const done = page.getByTestId('lecture-done');
    await done.waitFor({ timeout: 14_000 });
    expect(await done.innerText()).toMatch(/Ratio[\s\S]*\+\d+ rating[\s\S]*\+\d+ XP/);
    await expect.poll(async () => (await game())?.rating, SAVED).toBeGreaterThan(700);
    // The next lecture plays, without anything on it
    await expect.poll(async () => (await videoNow(page)).title).toBe('02 Percent');
    await wait(1500);
    expect(await page.getByTestId('cheers').count()).toBe(0);

    // On Home the video plays on in its small window: still quiet. When it stops, the card comes
    await page.keyboard.press('Alt+2');
    await wait(1200);
    expect(await page.getByTestId('cheers').count()).toBe(0);
    await page.evaluate(() => window.lecture()!.pause());
    const card = page.getByTestId('cheers');
    await card.waitFor();
    expect(await card.innerText()).toMatch(/01 Ratio[\s\S]*rating, now[\s\S]*XP/);
    await card.getByRole('button', { name: 'My rank' }).click();
    await expect.poll(async () => Number((await page.getByTestId('rating').innerText()).replace(/\D/g, ''))).toBeGreaterThan(700);
    expect(await page.evaluate(() => (window as unknown as { seen: boolean[] }).seen)).toEqual([]);
    await expect.poll(async () => (await game())?.news, SAVED).toEqual([]);
  });

  it('does not come from jumping to the end, and the app says why', async () => {
    app = await openApp();
    const { page } = app;
    await addFolder(page);
    await openLecture(page, 'Percent');
    await wait(500);
    await page.keyboard.press('9');
    const done = page.getByTestId('lecture-done');
    await done.waitFor({ timeout: 8000 });
    expect(await done.innerText()).toMatch(/You saw \d+% of it/);
    expect(await done.innerText()).not.toMatch(/rating[\s\S]*XP/);
    await wait(2500);
    expect((await game())?.rating).toBe(700);
  });

  it('stays the same when a lecture is only ticked off', async () => {
    app = await openApp();
    const { page } = app;
    await addFolder(page);
    await page.keyboard.press('x');
    await page.getByText('Rating comes only from really watching it.').waitFor();
    await expect.poll(async () => (await savedLibrary(page))?.playlists[0].videos.filter((video) => video.completed).length, SAVED).toBe(1);
    expect((await game())?.rating).toBe(700);
  });
});

describe('the page with rank and quests', () => {
  it('counts what was studied before, and shows quests, boss, race and the graph', async () => {
    const page = await withHistory();
    const rating = Number((await page.getByTestId('rating').innerText()).replace(/\D/g, ''));
    expect(rating).toBeGreaterThan(1200);
    expect(await page.getByTestId('quest').count()).toBe(3);
    expect(await page.getByTestId('boss').innerText()).toMatch(/\d+ \/ \d+/);
    expect((await page.getByTestId('race-text').innerText()).length).toBeGreaterThan(10);
    await tab('records');
    const graph = page.getByRole('img', { name: /^Rating from/ });
    await graph.focus();
    await page.keyboard.press('ArrowLeft');
    expect(await page.getByTestId('graph-readout').innerText()).toMatch(/: \d+ /);
    expect(await page.getByTestId('level').count()).toBe(5);
    expect(await page.getByTestId('milestone').count()).toBe(12);
    await expect.poll(async () => (await game())?.rating, SAVED).toBe(rating);
  });

  it('sells colours for XP, which stay after a reload and leave the clock alone', async () => {
    const page = await withHistory();
    const color = (name: string) => page.evaluate((key) => getComputedStyle(document.documentElement).getPropertyValue(key).trim(), name);
    const before = await color('--blue');
    await tab('store');
    const balance = async () => Number((await page.getByTestId('store-balance').innerText()).replace(/\D/g, ''));
    const money = await balance();
    const item = page.getByTestId('item-palette-mango');
    await item.getByRole('button', { name: /^Buy/ }).click();
    expect(await balance()).toBe(money); // it asks once more
    await item.getByRole('button', { name: /^Yes, spend/ }).click();
    expect(await balance()).toBe(money - 6000);
    expect(await color('--blue')).toBe('#c2410c');
    await expect.poll(async () => (await game())?.wears.palette, SAVED).toBe('palette-mango');

    await page.reload();
    await expect.poll(() => color('--blue')).toBe('#c2410c');
    await page.keyboard.press('Alt+2');
    const clock = page.locator('.clock.is-hero');
    expect(await clock.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgb(255, 224, 51)');
    await page.keyboard.press('Alt+6');
    await tab('store');
    await item.getByRole('button', { name: 'On' }).click();
    expect(await color('--blue')).toBe(before);
  });

  it('compares friends by codes, without any server', async () => {
    const page = await withHistory();
    await tab('friends');
    const field = page.getByTestId('friend-code');
    const add = page.getByRole('button', { name: 'Add', exact: true });
    const mine = await page.getByTestId('my-code').innerText();
    expect(mine).toMatch(/^SVP-[0-9A-Z]+$/);
    await field.fill(mine);
    await add.click();
    await page.getByText('That is your own code.').waitFor();
    expect(await page.getByTestId('board-row').count()).toBe(1);

    const code = writeCode({ id: 'QW3RTY', name: 'Ravi', rating: 2500, minutes: 9000, streak: 41, week: mondayOf(toLocalDateKey()) });
    await field.fill(`Beat me! ${code.slice(0, -3)}ABC`);
    await add.click();
    await page
      .getByRole('alert')
      .getByText(/somebody changed it/)
      .waitFor();
    await field.fill(`Beat me!\n${code}`);
    await add.click();
    const rows = page.getByTestId('board-row');
    await expect.poll(() => rows.count()).toBe(2);
    expect(await rows.first().innerText()).toMatch(/Ravi[\s\S]*Visharad 2500[\s\S]*150h/);
    expect(await page.getByTestId('duel').innerText()).toMatch(/Shalin[\s\S]*VS[\s\S]*Ravi/);
    await expect.poll(async () => (await game())?.friends.length, SAVED).toBe(1);
    await page.getByRole('button', { name: 'Remove Ravi' }).click();
    expect(await rows.count()).toBe(1);
  });

  it('makes a picture to share, and keeps the names of playlists out of it when asked', async () => {
    const page = await withHistory({
      // Writes down every word that is painted
      before: () => {
        const words: string[] = [];
        Object.assign(window, { words });
        const paint = CanvasRenderingContext2D.prototype.fillText;
        CanvasRenderingContext2D.prototype.fillText = function (text, ...rest) {
          words.push(text);
          paint.call(this, text, ...rest);
        };
      },
    });
    const words = () => page.evaluate(() => (window as unknown as { words: string[] }).words.splice(0).join(' | '));
    await tab('cards');
    await page.getByRole('button', { name: 'This month' }).click();
    await wait(300);
    expect(await words()).toMatch(/English Grammar|SSC CGL Maths|Indian Polity/);
    await page.getByTestId('cards-private').click();
    await wait(300);
    const shown = await words();
    expect(shown).toMatch(/of real, honest study/);
    expect(shown).not.toMatch(/English Grammar|SSC CGL Maths|Indian Polity|વ્યાકરણ/);
    const waiting = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Save picture' }).click();
    const file = await waiting;
    expect(file.suggestedFilename()).toMatch(/^Study card .*\.png$/);
    const png = readFileSync(await file.path());
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1080, 1920]);
  });
});

describe('Monk Mode', () => {
  it('takes the list and the messages away, and ends when the lecture is left', async () => {
    app = await openApp();
    const { page } = app;
    await addFolder(page);
    await openLecture(page, 'Teacher');
    await openSpeedMenu(page);
    await page.getByTestId('monk-switch').click();
    await expect.poll(() => page.locator('.study').getAttribute('class')).toContain('is-theater');
    const time = async () => (await page.getByTestId('monk-chip').innerText()).trim();
    await expect.poll(time, { timeout: 9000 }).toMatch(/^0:(0[3-9]|1\d) \/ 25:00$/);
    await page.keyboard.press('Escape');
    // No message while the lecture plays
    await page.keyboard.press('x');
    await wait(400);
    expect(await page.locator('.toast-item').count()).toBe(0);

    await openSpeedMenu(page);
    await page.getByTestId('monk-switch').click();
    expect(await page.getByTestId('monk-chip').count()).toBe(0);
    await expect.poll(() => page.locator('.study').getAttribute('class')).not.toContain('is-theater');
  });

  it('starts from the page with the quests', async () => {
    app = await openApp();
    const { page } = app;
    await addFolder(page);
    await page.keyboard.press('Alt+6');
    await page.getByTestId('monk-50').click();
    await expect.poll(async () => (await videoNow(page)).playing).toBe(true);
    expect(await page.getByTestId('monk-chip').innerText()).toContain('/ 50:00');
  });
});
