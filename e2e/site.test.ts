import { chromium, type Page } from 'playwright-core';
import { afterEach, describe, expect, inject, it } from 'vitest';
import { addFolder, type App, openApp, videoNow, wait } from './app';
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

  it('has both buttons on the first screen of a normal laptop', async () => {
    app = await openApp({ isNew: true });
    const { page } = app;
    await page.getByRole('group', { name: 'Play this page' }).waitFor();
    for (const [width, height] of [
      [1280, 600],
      [1366, 625],
      [1536, 730],
      [1920, 945],
    ]) {
      await page.setViewportSize({ width, height });
      const [buttons, bar] = await page.evaluate(() => ['.w-go', '.w-bar'].map((name) => document.querySelector(name)!.getBoundingClientRect()));
      expect(buttons.bottom, `in a window of ${width} x ${height}`).toBeLessThan(bar.top);
    }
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
    for (const path of ['', 'guide/', 'film/', 'youtube-playlist/', '404.html']) {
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

describe('the film', () => {
  const now = (page: Page) =>
    page
      .locator('video[aria-label]')
      .evaluate((el: HTMLVideoElement) => ({ playing: !el.paused && el.readyState > 2, time: Math.floor(el.currentTime) }));

  it('flies to a mission with one click', async () => {
    app = await openApp({ isNew: true });
    const { page } = app;
    await page.goto(inject('url'));
    await page.getByRole('link', { name: /^Watch the film \(/ }).click();
    await page.getByRole('heading', { level: 1, name: 'Every button in five minutes' }).waitFor();
    // Nothing of it is loaded before somebody wants to see it
    expect(await page.locator('video').evaluate((el: HTMLVideoElement) => el.buffered.length)).toBe(0);
    await page.getByRole('link', { name: 'Cut the board: play from 1:03' }).click();
    await expect.poll(() => now(page)).toEqual({ playing: true, time: 63 });
    expect(new URL(page.url()).hash).toBe('#t=63');
    // From a list of search results, straight into one part
    await page.goto(`${inject('url')}film/?t=207`);
    await page.locator('video').evaluate((el: HTMLVideoElement) => el.play());
    await expect.poll(async () => (await now(page)).time).toBeGreaterThanOrEqual(207);
    expect(app.errors).toEqual([]);
  });

  it.each(['film/', '#guide'])('goes on with the light file when the browser cannot play the large one after all: %s', async (place) => {
    app = await openApp();
    const { page } = app;
    // The beginning of the file is as it should be, so the browser takes it. Only its pictures are broken
    await page.route(/-1080p\.mp4$/, async (route) => {
      const answer = await route.fetch();
      const from = Number(/bytes (\d+)-/.exec(answer.headers()['content-range'] ?? '')?.[1] ?? 0);
      const body = await answer.body();
      await route.fulfill({ response: answer, body: body.fill(0, Math.max(0, Math.min(body.length, 1_000_000 - from))) });
    });
    await page.goto(inject('url') + place);
    const film = page.locator('video[aria-label]');
    await film.evaluate((el: HTMLVideoElement) => {
      el.currentTime = 63;
      return Promise.race([el.play().catch(() => {}), new Promise((done) => setTimeout(done, 3000))]);
    });
    await expect
      .poll(() => film.evaluate((el: HTMLVideoElement) => el.currentSrc.split('/').pop()), { timeout: 20_000 })
      .toBe('smart-video-player-pro.mp4');
    await expect.poll(() => now(page), { timeout: 10_000 }).toMatchObject({ playing: true });
    expect((await now(page)).time).toBeGreaterThanOrEqual(63);
    expect((await now(page)).time).toBeLessThan(75);
  });

  it('is in the guide of the app too, where the lecture stops for it', async () => {
    app = await openApp();
    const { page, context } = app;
    await addFolder(page);
    await page.locator('.lectures').getByText('Teacher', { exact: true }).click();
    await expect.poll(async () => (await videoNow(page)).playing).toBe(true);
    await page.keyboard.press('Alt+5');
    const film = page.getByLabel('Film: every button in five minutes');
    await film.evaluate((el: HTMLVideoElement) => el.play());
    await expect.poll(async () => (await videoNow(page)).playing).toBe(false);
    expect(await now(page)).toMatchObject({ playing: true });
    // Without internet there is no hole in the page
    await context.setOffline(true);
    await page.keyboard.press('Alt+2');
    await page.keyboard.press('Alt+5');
    await page.getByRole('heading', { name: 'Tell a friend' }).waitFor();
    expect(await film.count()).toBe(0);
  });
});

describe('story of the maker', () => {
  it('has a page of its own, where it writes itself on the board without any button', async () => {
    app = await openApp();
    const { page } = app;
    await page.getByRole('heading', { name: 'My playlists' }).waitFor();
    // Nothing stands between a student and his playlists
    expect(await story(page).count()).toBe(0);
    await page.getByRole('link', { name: 'Watch Shalin’s story' }).click();
    await page.getByRole('heading', { level: 1, name: 'Shalin’s story' }).waitFor();
    expect(new URL(page.url()).hash).toBe('#story');
    expect(await page.evaluate(() => scrollY)).toBe(0);
    await expect.poll(() => written(page), { timeout: 8000 }).toBeGreaterThan(3);
    // There is nothing to press: no bar, no button, only he himself
    expect(await story(page).getByRole('button').count()).toBe(1);
    // It goes on by itself to its end, and stays there to be read
    await page.clock.install();
    await wait(300);
    await page.clock.runFor(60_000);
    expect(await written(page)).toBe(await page.locator('.maker-part i').count());
    expect(await story(page).evaluate((el) => el.classList.contains('is-playing'))).toBe(false);
    await story(page).getByRole('button', { name: 'Say hello to Shalin Chaudhary' }).click();
    expect(await page.locator('.maker-says').innerText()).toBe('Namaste!');
    expect(await page.locator('.maker-me img').evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(400);
    await page.goBack();
    await page.getByRole('heading', { name: 'My playlists' }).waitFor();
    expect(app.errors).toEqual([]);
  });

  it('stops when nobody looks', async () => {
    app = await openApp({ isNew: true });
    const { page } = app;
    await page.goto(`${inject('url')}#maker`);
    await story(page).scrollIntoViewIfNeeded();
    await expect.poll(() => written(page), { timeout: 8000 }).toBeGreaterThan(1);
    await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
    await wait(300);
    expect(await story(page).evaluate((el) => el.classList.contains('is-playing'))).toBe(false);
  });
});
