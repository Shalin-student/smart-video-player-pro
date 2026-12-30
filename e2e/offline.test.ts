import { afterEach, expect, it } from 'vitest';
import { addFolder, type App, loaded, openApp, openNotebook, videoNow, wait } from './app';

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
  await page.evaluate(() => document.exitFullscreen().catch(() => {}));
  await page.keyboard.press('Alt+4');
  await page.getByRole('heading', { name: 'Study plan' }).waitFor();
  expect(await page.evaluate(() => caches.keys())).toContain('another-app-v1');
  expect(app.errors).toEqual([]);
});
