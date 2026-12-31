import { afterEach, expect, inject, it } from 'vitest';
import { addFolder, type App, leaveFullscreen, loaded, openApp, openNotebook, videoNow, wait } from './app';

let app: App;
afterEach(() => app.close());

it('works without internet, also the parts that were never opened, and leaves other apps alone', async () => {
  app = await openApp();
  const { page, context } = app;
  await page.evaluate(() => caches.open('another-app-v1'));
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  await addFolder(page);
  await wait(1200);

  await context.setOffline(true);
  await page.reload();
  await loaded(page);
  await page.keyboard.press(' ');
  await wait(600);
  expect((await videoNow(page)).playing).toBe(true);
  await openNotebook(page);
  await page.getByTestId('ribbon-lead').click();
  await leaveFullscreen(page);
  await page.keyboard.press('Alt+4');
  await page.getByRole('heading', { name: 'Study plan' }).waitFor();
  expect(await page.evaluate(() => caches.keys())).toContain('another-app-v1');

  // A page that needs internet leads back into the app
  await page.goto(`${inject('url')}guide/`);
  await page.getByRole('heading', { name: 'My playlists' }).waitFor();
  expect(new URL(page.url()).pathname).toBe(new URL(inject('url')).pathname);
  expect(app.errors).toEqual([]);
});

it('starts by itself when a file gets lost on a weak connection, and says so when it never comes', async () => {
  app = await openApp({ files: [] });
  const { context, page } = app;
  // Like on the first visit, when nothing is saved yet
  const forget = async () => {
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
      for (const worker of await navigator.serviceWorker.getRegistrations()) await worker.unregister();
      for (const name of await caches.keys()) await caches.delete(name);
    });
  };
  await forget();
  let lost = 1;
  await context.route(/\/assets\/main-[^/]*\.js$/, (route) => (lost-- > 0 ? route.abort('connectionreset') : route.continue()));
  await page.reload();
  await page
    .getByRole('button', { name: /add playlist/i })
    .first()
    .waitFor();
  expect(lost).toBeLessThan(0);
  await forget();
  lost = 100;
  await page.reload();
  await page.getByRole('heading', { name: 'The app did not arrive.' }).waitFor({ timeout: 15_000 });
  lost = 0;
  await page.getByRole('button', { name: 'Try again' }).click();
  await page
    .getByRole('button', { name: /add playlist/i })
    .first()
    .waitFor();
  expect(app.errors).toEqual([]);
});

it('saves only what the app needs: no pictures of the front page and no pages for search engines', async () => {
  app = await openApp();
  const { page } = app;
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  const saved = await page.evaluate(async () => {
    const [name] = (await caches.keys()).filter((key) => key.startsWith('smart-video-player-pro-'));
    return (await (await caches.open(name)).keys()).map((request) => new URL(request.url).pathname);
  });
  expect(saved.some((path) => path.endsWith('/index.html'))).toBe(true);
  expect(saved.filter((path) => /pictures|licenses|guide|sitemap|robots|llms|404/.test(path))).toEqual([]);
});
