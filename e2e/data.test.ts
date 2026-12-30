import { afterEach, describe, expect, it } from 'vitest';
import { addFolder, type App, loaded, openApp, openLecture, savedVideos, videoNow, wait } from './app';

let app: App;
afterEach(async () => {
  const { errors } = app;
  await app.close();
  expect(errors).toEqual([]);
});

describe('the videos of the student', () => {
  it('are never copied: only a link to the folder is stored', async () => {
    app = await openApp();
    const { page } = app;
    await addFolder(page);
    await openLecture(page, 'Teacher');
    await wait(4000);
    const stored = await page.evaluate(async () => {
      const found: string[] = [];
      const look = (value: unknown, path: string, depth = 0): void => {
        if (value === null || typeof value !== 'object' || depth > 9) return;
        if (value instanceof Blob || value instanceof ArrayBuffer || (ArrayBuffer.isView(value) && value.byteLength > 50_000)) {
          found.push(path);
          return;
        }
        if (value instanceof FileSystemHandle) return;
        for (const [key, inner] of Object.entries(value)) look(inner, `${path}.${key}`, depth + 1);
      };
      for (const { name } of await indexedDB.databases()) {
        const db = await new Promise<IDBDatabase>((done, fail) => {
          const open = indexedDB.open(name!);
          open.onsuccess = () => done(open.result);
          open.onerror = () => fail(open.error);
        });
        for (const store of db.objectStoreNames) {
          const all = await new Promise<unknown[]>((done) => {
            const get = db.transaction(store).objectStore(store).getAll();
            get.onsuccess = () => done(get.result);
          });
          look(all, `${name}/${store}`);
        }
        db.close();
      }
      for (const name of await caches.keys())
        for (const request of await (await caches.open(name)).keys()) if (/\.(mp4|webm|mkv)$/.test(request.url)) found.push(request.url);
      const root: string[] = [];
      const top = (await navigator.storage.getDirectory()) as unknown as { keys: () => AsyncIterable<string> };
      for await (const name of top.keys()) root.push(name);
      return { found, root };
    });
    expect(stored.found).toEqual([]);
    expect(stored.root).toEqual(['SSC Maths']); // the folder of this test itself
  });

  it('go on where they were after the page is closed', async () => {
    app = await openApp();
    const { page, context } = app;
    await addFolder(page);
    await openLecture(page, 'Teacher');
    await wait(6500);
    const before = (await videoNow(page)).time;
    expect(before).toBeGreaterThan(5);
    const url = page.url();
    await page.close(); // like closing the tab, without a pause before
    const again = await context.newPage();
    await again.goto(url);
    await loaded(again);
    await wait(500);
    const after = await videoNow(again);
    expect(after.title).toBe('03 Teacher');
    expect(Math.abs(after.time - before)).toBeLessThan(2);
  });

  it('keep their progress when a file or the whole disk is gone', async () => {
    app = await openApp();
    const { page } = app;
    await addFolder(page);
    await openLecture(page, 'Teacher');
    await wait(5800);
    await page.keyboard.press('k');
    await wait(300);
    const remove = (name: string) =>
      page.evaluate(async (file) => {
        const folder = await (await navigator.storage.getDirectory()).getDirectoryHandle('SSC Maths');
        await folder.removeEntry(file);
      }, name);
    await remove('02 Percent.mp4');
    await openLecture(page, 'Percent');
    await wait(1200);
    expect(await page.locator('.stage-card').count()).toBeGreaterThan(0); // says what is missing
    // The others still play, and nothing was forgotten
    await openLecture(page, 'Ratio');
    await wait(1200);
    expect(await videoNow(page)).toMatchObject({ title: '01 Ratio', playing: true });
    await page.reload();
    await loaded(page);
    expect(await savedVideos(page)).toHaveLength(3);
    await openLecture(page, 'Teacher');
    await loaded(page);
    await wait(300);
    expect((await videoNow(page)).time).toBeGreaterThan(4);
  });
});

it('shows the folders of a course as chapters, each one with its lectures in the right order', async () => {
  app = await openApp({ files: ['Ch 10 Test/01 Ratio.mp4', 'Ch 2 Percent/01 Ratio.mp4', 'Ch 1 Ratio/02 Percent.mp4', 'Ch 1 Ratio/01 Ratio.mp4'] });
  const { page } = app;
  await addFolder(page);
  const rows = () =>
    page
      .locator('.lectures-list > li')
      .evaluateAll((all) =>
        all.map(
          (row) => row.querySelector('.lecture-title, b')?.textContent + (row.querySelector('b') ? ` ${row.querySelector('.num')?.textContent}` : '')
        )
      );
  expect(await rows()).toEqual(['Ch 1 Ratio 0/2', 'Ratio', 'Percent', 'Ch 2 Percent 0/1', 'Ratio', 'Ch 10 Test 0/1', 'Ratio']);
  await page.keyboard.press('x');
  await expect.poll(rows).toContain('Ch 1 Ratio 1/2');
  expect(app.errors).toEqual([]);
});
