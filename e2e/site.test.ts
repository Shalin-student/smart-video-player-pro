import { chromium, type Page } from 'playwright-core';
import { afterEach, describe, expect, inject, it } from 'vitest';
import { type App, openApp, wait } from './app';
import { CHROME } from './chrome';

let app: App | undefined;
afterEach(async () => {
  await app?.close();
  app = undefined;
});

const frontPage = (page: Page) => page.locator('#welcome');
const story = (page: Page) => page.locator('.maker');
const written = (page: Page) => page.locator('.maker .is-said').count();

describe('front page', () => {
  it('is what a new visitor sees, and one click opens the app, for ever', async () => {
    app = await openApp({ isNew: true });
    const { page } = app;
    expect(await page.title()).toContain('Smart Video Player Pro');
    await page.getByRole('heading', { level: 1, name: /studies with you/ }).waitFor();
    expect(await page.locator('#root').evaluate((root) => root.childElementCount)).toBe(0);

    await page.getByRole('link', { name: 'Open the app' }).first().click();
    await page.getByRole('heading', { name: 'My playlists' }).waitFor();
    expect(await frontPage(page).count()).toBe(0);
    expect(new URL(page.url()).hash).toBe('#home');

    await page.goto(inject('url'));
    await page.getByRole('heading', { name: 'My playlists' }).waitFor();
    expect(await frontPage(page).count()).toBe(0);
    expect(app.errors).toEqual([]);
  });

  it('does not stand in the way of somebody who follows a link into the app', async () => {
    app = await openApp({ isNew: true });
    const { page } = app;
    await page.goto(`${inject('url')}?from=chat#guide`);
    await page.getByRole('heading', { name: 'Guide', exact: true }).waitFor();
    expect(await frontPage(page).count()).toBe(0);
  });

  it('plays itself like a lecture, can be drawn on, and is shown again from the guide', async () => {
    app = await openApp();
    const { page } = app;
    await page.keyboard.press('Alt+5');
    await page.getByRole('link', { name: 'Front page' }).click();
    await frontPage(page).waitFor();
    const bar = page.getByRole('group', { name: 'Play this page' });
    await bar.waitFor();
    await bar.getByRole('button', { name: /^Speed/ }).click();
    await bar.getByRole('button', { name: 'Play this page' }).click();
    await wait(1500);
    const top = await page.evaluate(() => scrollY);
    expect(top).toBeGreaterThan(40);
    await page.mouse.wheel(0, 10);
    await wait(400);
    const stopped = await page.evaluate(() => scrollY);
    await wait(400);
    expect(await page.evaluate(() => scrollY)).toBe(stopped);

    // The timeline can be pulled like the one of a video
    const track = page.getByRole('slider', { name: 'Place on this page' });
    await track.fill('200');
    await expect.poll(() => track.getAttribute('aria-valuetext')).toMatch(/^3:(19|20|21), /);

    const board = page.getByLabel('Draw here with your finger, pen or mouse');
    await board.scrollIntoViewIfNeeded();
    // This page scrolls softly: wait until the board stands still
    let place = NaN;
    await expect
      .poll(
        async () => {
          const last = place;
          place = (await board.boundingBox())!.y;
          return place === last;
        },
        { interval: 200 }
      )
      .toBe(true);
    const box = (await board.boundingBox())!;
    await page.mouse.move(box.x + 60, box.y + 60);
    await page.mouse.down();
    await page.mouse.move(box.x + 160, box.y + 90, { steps: 5 });
    await page.mouse.up();
    const ink = await board.evaluate((el: HTMLCanvasElement) =>
      el
        .getContext('2d')!
        .getImageData(0, 0, el.width, el.height)
        .data.some((value) => value > 0)
    );
    expect(ink).toBe(true);
    expect(app.errors).toEqual([]);
  });

  it.each([
    ['a phone', { width: 360, height: 740 }],
    ['a laptop', { width: 1366, height: 768 }],
  ])('fits on %s', async (_, viewport) => {
    app = await openApp({ isNew: true, viewport });
    const { page } = app;
    for (const path of ['', 'guide/', 'youtube-playlist/', '404.html']) {
      await page.goto(inject('url') + path);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), path).toBeLessThanOrEqual(0);
    }
  });
});

describe('other public pages', () => {
  it('lead from one to the next and into the app', async () => {
    app = await openApp({ isNew: true });
    const { page } = app;
    await page.goto(`${inject('url')}smart-speed/`);
    await page.getByRole('heading', { level: 1, name: /Faster through a lecture/ }).waitFor();
    await page.getByRole('link', { name: 'Draw on a video' }).last().click();
    await page.getByRole('heading', { level: 1, name: /Notes that know/ }).waitFor();
    await page.getByRole('link', { name: 'Open the app' }).first().click();
    await page.getByRole('heading', { name: 'My playlists' }).waitFor();
    expect(app.errors).toEqual([]);
  });

  it('are there without any script, and so is the whole story', async () => {
    const browser = await chromium.launch(CHROME);
    try {
      const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 1280, height: 800 } });
      const page = await context.newPage();
      await page.goto(inject('url'));
      expect(await page.locator('h1').innerText()).toMatch(/studies/);
      const board = page.locator('.maker-board');
      await board.scrollIntoViewIfNeeded();
      // The page scrolls softly, and what is far away is not drawn yet
      await expect.poll(() => board.innerText()).toMatch(/First it was only for me/);
      const missing = await page.goto(`${inject('url')}nothing/here`);
      expect(missing?.status()).toBe(404);
      expect(await page.locator('h1').innerText()).toMatch(/not in the lecture/);
    } finally {
      await browser.close();
    }
  });
});

describe('story of the maker', () => {
  it('writes itself on the board of the home page when somebody comes, and obeys its buttons', async () => {
    app = await openApp();
    const { page } = app;
    await page.locator('.home-maker').scrollIntoViewIfNeeded();
    await story(page).scrollIntoViewIfNeeded();
    await expect.poll(() => written(page), { timeout: 8000 }).toBeGreaterThan(3);
    await story(page).getByRole('button', { name: 'Pause' }).click();
    const words = await written(page);
    await wait(700);
    expect(await written(page)).toBe(words);

    // Straight into the last part, and to its end
    await story(page)
      .getByRole('button', { name: /^Speed/ })
      .click();
    await story(page)
      .getByRole('button', { name: /^Speed/ })
      .click();
    await story(page).getByRole('button', { name: 'For you' }).press('Enter');
    await story(page).getByRole('button', { name: 'Play the story again' }).waitFor({ timeout: 15_000 });
    expect(await written(page)).toBe(await page.locator('.maker-part i').count());
    expect(await page.locator('.maker-says').innerText()).toBe('Your turn!');

    await story(page).getByRole('button', { name: 'Say hello to Shalin Chaudhary' }).click();
    expect(await page.locator('.maker-says').innerText()).toBe('Namaste!');
    expect(await page.locator('.maker-me img').evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(400);
    expect(app.errors).toEqual([]);
  });

  it('stops when nobody looks', async () => {
    app = await openApp();
    const { page } = app;
    await page.locator('.home-maker').scrollIntoViewIfNeeded();
    await story(page).scrollIntoViewIfNeeded();
    await expect.poll(() => written(page), { timeout: 8000 }).toBeGreaterThan(1);
    await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
    await wait(300);
    expect(await story(page).evaluate((el) => el.classList.contains('is-playing'))).toBe(false);
  });
});
