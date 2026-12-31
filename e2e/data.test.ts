import type { Page } from 'playwright-core';
import { afterEach, describe, expect, it } from 'vitest';
import { addFolder, type App, loaded, openApp, openLecture, pickSpeed, savedVideos, videoNow, wait } from './app';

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

describe('files that are not as they should be', () => {
  /** Changes a file of the folder: only its first part is there, or a piece in its middle is nonsense. */
  const spoil = (page: Page, name: string, { keep = 1, nonsense = [0, 0] }: { keep?: number; nonsense?: [from: number, to: number] }) =>
    page.evaluate(
      async ({ name, keep, nonsense }) => {
        const course = await (await navigator.storage.getDirectory()).getDirectoryHandle('SSC Maths');
        const file = await course.getFileHandle(name, { create: true });
        const data = new Uint8Array(await (await file.getFile()).arrayBuffer());
        for (let i = Math.round(data.length * nonsense[0]); i < data.length * nonsense[1]; i++) data[i] = (i * 131 + (i >> 5)) & 255;
        const out = await file.createWritable();
        await out.write(data.subarray(0, Math.round(data.length * keep)));
        await out.close();
      },
      { name, keep, nonsense }
    );

  it('a damaged place is left behind, and the lecture goes on with its speed', async () => {
    app = await openApp();
    const { page } = app;
    await spoil(page, '03 Teacher.mp4', { nonsense: [0.4, 0.46] });
    await addFolder(page);
    await openLecture(page, 'Teacher');
    await loaded(page);
    await pickSpeed(page, 1.5);
    await page.keyboard.press('Escape');
    await page.keyboard.press('3');
    if (!(await videoNow(page)).playing) await page.keyboard.press('k');
    await page.getByText(/^This file is damaged here\. Going on at 0:\d\d$/).waitFor();
    await expect.poll(async () => (await videoNow(page)).time, { timeout: 15_000 }).toBeGreaterThan(24);
    expect(await videoNow(page)).toMatchObject({ playing: true, rate: 1.5 });
    expect(await page.getByRole('alert').count()).toBe(0);
  });

  it('a download that stopped in its middle says so, and what is there can be watched', async () => {
    app = await openApp();
    const { page } = app;
    await spoil(page, '03 Teacher.mp4', { keep: 0.5 });
    await spoil(page, '02 Percent.mp4', { keep: 0 });
    await spoil(page, '._03 Teacher.mp4', { keep: 0 });
    await addFolder(page);
    // What a Mac writes next to every file is no lecture
    expect(await page.locator('.lecture-title').allInnerTexts()).toEqual(['Ratio', 'Percent', 'Teacher']);
    await openLecture(page, 'Teacher');
    await loaded(page);
    await page.keyboard.press('4');
    if (!(await videoNow(page)).playing) await page.keyboard.press('k');
    const problem = page.getByRole('alert');
    await problem.getByRole('heading', { name: 'The end of this file is missing' }).waitFor();
    await page.keyboard.press('0');
    await expect.poll(async () => (await videoNow(page)).time, { timeout: 5000 }).toBeGreaterThan(0.5);
    expect((await videoNow(page)).playing).toBe(true);
    expect(await problem.count()).toBe(0);

    await openLecture(page, 'Percent');
    await problem.getByRole('heading', { name: 'This file is empty' }).waitFor();
    // The next lecture is not touched by it
    await openLecture(page, 'Ratio');
    await expect.poll(async () => (await videoNow(page)).playing).toBe(true);
    expect(await problem.count()).toBe(0);
  });

  it('tells a student that a sound or a picture has a format that no browser knows', async () => {
    app = await openApp({ files: ['06 Old sound.mp4', '07 Old picture.mp4', '01 Ratio.mp4'] });
    const { page } = app;
    await addFolder(page);
    const missing = page.getByRole('alert');
    for (const [lecture, title, button] of [
      ['Old sound', 'No sound in this browser', 'Play without sound'],
      ['Old picture', 'No picture in this browser', 'Play only the sound'],
    ]) {
      await openLecture(page, lecture);
      await loaded(page).catch(() => {});
      if (!(await videoNow(page)).playing) await page.keyboard.press('k');
      await missing.getByRole('heading', { name: title }).waitFor();
      expect((await videoNow(page)).playing).toBe(false);
      const { time } = await videoNow(page);
      await missing.getByRole('button', { name: button }).click();
      await expect.poll(async () => (await videoNow(page)).time).toBeGreaterThan(time + 1);
      expect(await missing.count()).toBe(0);
    }
    // A lecture with both is left alone
    await openLecture(page, 'Ratio');
    await wait(4500);
    expect(await missing.count()).toBe(0);
    expect((await videoNow(page)).playing).toBe(true);
  });
});
