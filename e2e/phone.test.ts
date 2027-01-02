import type { Page } from 'playwright-core';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { loaded, type Point, recordSpeed, savedLibrary, videoNow, wait } from './app';
import { Fingers } from './fingers';
import { buildForPhone, openPhone, type Phone } from './phone';

let phone: Phone;
beforeAll(buildForPhone);
afterEach(async () => {
  const { errors } = phone;
  if (process.env.SHOTS) await phone.page.screenshot({ path: '/tmp/phone.png' });
  await phone.close();
  expect(errors).toEqual([]);
});

const COURSE = {
  'Movies/SSC Maths/Ch 1/01 Ratio.mp4': '01 Ratio.mp4',
  'Movies/SSC Maths/Ch 2/02 Percent.mp4': '02 Percent.mp4',
  'Download/03 Teacher.mp4': '03 Teacher.mp4',
  'Download/Telegram/05 Sir writes.mp4': '05 Sir writes.mp4',
};
const addPlaylist = (page: Page) =>
  page
    .getByRole('button', { name: /add playlist/i })
    .first()
    .tap();
const addFolder = async ({ page }: Phone, name = 'SSC Maths') => {
  await addPlaylist(page);
  await page.getByRole('button', { name: 'Show my videos' }).tap();
  await page.locator('.phone-shelf-add').filter({ hasText: name }).first().tap();
  await loaded(page);
};
const source = (page: Page) => page.evaluate(() => window.lecture()?.currentSrc ?? '');
const turn = (page: Page, sideways: boolean) => page.setViewportSize(sideways ? { width: 844, height: 390 } : { width: 390, height: 844 });
/** The buttons on the picture go away by themselves. */
const showButtons = async (page: Page) => {
  const isHidden = async () => (await page.getByTestId('player-controls').getAttribute('class'))!.includes('is-hidden');
  if (await isHidden()) await page.locator('.picture').tap({ position: { x: 60, y: 60 } });
  await expect.poll(isHidden).toBe(false);
};
const isFull = (page: Page) => page.evaluate(() => document.querySelector('.player-frame.is-full') !== null);

describe('the videos of the phone', () => {
  it('are found in their folders, play from where they lie, and are still there after a restart', async () => {
    phone = await openPhone(COURSE);
    const { page } = phone;
    await expect.poll(() => phone.last('start')).toMatchObject({ window: true, sound: false });
    expect(phone.last('paint')).toMatchObject({ above: expect.stringMatching(/^#[0-9a-f]{6}$/), below: expect.stringMatching(/^#[0-9a-f]{6}$/) });
    await addPlaylist(page);
    await page.getByRole('button', { name: 'Show my videos' }).tap();
    const shelves = page.locator('.phone-shelf');
    await expect.poll(() => shelves.locator('b').allTextContents()).toEqual(['SSC Maths', 'Download', 'Telegram']);
    expect(await shelves.first().locator('.phone-shelf-text > span').textContent()).toContain('2 chapters · 2 videos');
    // A chapter can also be taken alone
    await page.getByRole('button', { name: 'Chapters of SSC Maths' }).tap();
    await expect.poll(() => page.locator('.phone-chapters b').allTextContents()).toEqual(['Ch 1', 'Ch 2']);
    if (process.env.SHOTS) await page.screenshot({ path: '/tmp/phone-chapters.png' });
    await shelves.first().locator('.phone-shelf-add').tap();
    await loaded(page);
    expect(await source(page)).toContain('/~file/');
    await page.getByTestId('play-button').tap();
    await wait(1200);
    expect(await videoNow(page)).toMatchObject({ playing: true });
    await page.getByTestId('next-button').tap();
    await expect.poll(() => phone.last('now')).toMatchObject({ title: '02 Percent', playing: true, own: true });
    await expect.poll(async () => (await videoNow(page)).time).toBeGreaterThan(2);

    // Only a few words about the files are stored, never a file
    const stored = await page.evaluate(async () => {
      const files: string[] = [];
      const answer = <T>(question: IDBRequest<T>) => new Promise<T>((done) => (question.onsuccess = () => done(question.result)));
      for (const { name } of await indexedDB.databases()) {
        const db = await answer(indexedDB.open(name!));
        for (const store of db.objectStoreNames) {
          const walk = (value: unknown): void => {
            if (value instanceof Blob || value instanceof ArrayBuffer) files.push(`${name}/${store}`);
            else if (value && typeof value === 'object') Object.values(value).forEach(walk);
          };
          walk(await answer(db.transaction(store).objectStore(store).getAll()));
        }
        db.close();
      }
      return files;
    });
    expect(stored).toEqual([]);

    await phone.restart();
    await phone.page.getByRole('button', { name: 'Open SSC Maths' }).tap();
    await loaded(phone.page);
    expect(await source(phone.page)).toContain('/~file/');
    expect((await videoNow(phone.page)).time).toBeGreaterThan(1);
    expect((await savedLibrary(phone.page))?.playlists.map(({ name, videos }) => [name, videos.length])).toEqual([['SSC Maths', 2]]);
  });

  it('can be allowed in part, or not at all', async () => {
    phone = await openPhone(COURSE, { setup: (it) => (it.allows = 'none') });
    const { page } = phone;
    await addPlaylist(page);
    await page.getByRole('button', { name: 'Show my videos' }).tap();
    await page.getByText(/Android did not allow it/).waitFor();
    await page.getByRole('button', { name: 'Open settings' }).tap();
    await expect.poll(() => phone.last('settings')).toBeTruthy();
    phone.allows = 'some';
    phone.access = 'some';
    await phone.back();
    await addPlaylist(page);
    await page.getByText('You see only the videos that you have allowed.').waitFor();
    phone.allows = 'all';
    await page.getByRole('button', { name: 'Allow more' }).tap();
    await page.getByText('You see only the videos that you have allowed.').waitFor({ state: 'detached' });
    expect(await page.locator('.phone-shelf').count()).toBe(3);
  });

  it('one that was deleted says so, and the next one plays', async () => {
    phone = await openPhone(COURSE);
    await addFolder(phone);
    phone.remove('Movies/SSC Maths/Ch 1/01 Ratio.mp4');
    await phone.restart();
    const { page } = phone;
    await page.getByRole('button', { name: 'Open SSC Maths' }).tap();
    await page.getByRole('heading', { name: 'This video was not found' }).waitFor();
    await page.locator('.lectures').getByText('Percent').tap();
    await loaded(page);
    await expect.poll(() => phone.last('now')).toMatchObject({ title: '02 Percent' });
  });

  it('are read in parts for Smart Adaptive', async () => {
    phone = await openPhone(COURSE);
    const { page } = phone;
    await addFolder(phone, 'Telegram');
    await page.getByTestId('settings-button').tap();
    await page.getByTestId('smart-adaptive-toggle').tap();
    await phone.back();
    const speeds = await recordSpeed(page);
    await showButtons(page);
    await page.getByTestId('play-button').tap();
    await expect.poll(async () => (await videoNow(page)).time, { timeout: 40_000 }).toBeGreaterThan(22);
    const seen = await speeds();
    const fastest = (from: number, to: number) => Math.max(...seen.filter(({ time }) => time >= from && time < to).map(({ rate }) => rate));
    // He looks at the class until 12 s, and then he writes
    expect(fastest(5, 11)).toBeGreaterThan(fastest(17, 22) + 0.1);
  });
});

describe('nothing of the student gets lost', () => {
  const notebook = async ({ page }: Phone) => {
    await page.getByTestId('enter-notebook-mode-btn').tap();
    await page.getByTestId('notebook').waitFor();
  };
  const reopen = async () => {
    await phone.open();
    await phone.page.getByRole('button', { name: 'Open SSC Maths' }).tap();
    await loaded(phone.page);
  };

  it('when the phone is almost full, and Android deletes the databases of the app', async () => {
    phone = await openPhone(COURSE);
    await addFolder(phone);
    await notebook(phone);
    await phone.page.keyboard.type('Ratio = a : b 🔥');
    await phone.page.getByRole('button', { name: 'More tools' }).tap();
    await phone.page.getByRole('button', { name: 'Save and PDF' }).tap();
    await phone.page.getByText(/Saved in your downloads/).waitFor();
    await phone.back();
    await expect.poll(async () => JSON.stringify(await savedLibrary(phone.page))).toContain('a : b 🔥');
    expect(phone.safe).toEqual({});
    await phone.send('hidden');
    await expect.poll(() => phone.safe.library ?? '').toContain('a : b 🔥');
    const { folders, files } = JSON.parse(phone.safe.library!) as { folders: unknown[]; files: unknown[] };
    expect(folders).toMatchObject([[expect.any(String), { phone: 'folder', name: 'SSC Maths' }]]);
    expect(files).toHaveLength(2);
    expect(phone.safe.drafts).toBeUndefined();

    await phone.loseDatabases();
    await reopen();
    expect(phone.heard.some(({ what }) => what === 'askToRead' || what === 'chooseFolder')).toBe(false);
    await expect.poll(async () => JSON.stringify(await savedLibrary(phone.page))).toContain('a : b 🔥');

    // Everything is as before, so the safe is not opened at the next start
    await phone.send('hidden');
    await wait(300);
    let isOpened = false;
    phone.page.context().on('request', (request) => (isOpened ||= request.url().endsWith('/~safe/library')));
    await phone.restart();
    await phone.page.getByRole('button', { name: 'Open SSC Maths' }).waitFor();
    await wait(500);
    expect(isOpened).toBe(false);

    // Who deletes everything himself does not get it back
    await phone.page.evaluate(() => (window.location.hash = '#analytics'));
    await phone.page.getByRole('button', { name: 'Reset everything' }).tap();
    await phone.page.getByRole('dialog').getByRole('button', { name: 'Reset everything' }).tap();
    await expect.poll(() => Object.keys(phone.safe)).toEqual([]);
    await phone.page.close();
    await phone.open();
    await phone.page.getByText('New playlist').waitFor();
    expect(await phone.page.getByRole('button', { name: 'Open SSC Maths' }).count()).toBe(0);
  });

  it('when Android closes the app while a notebook is not saved', async () => {
    phone = await openPhone(COURSE);
    await addFolder(phone);
    await notebook(phone);
    await phone.page.keyboard.type('first line');
    await phone.page.keyboard.press('Enter');
    await phone.page.keyboard.type('still typing');
    await phone.send('hidden');
    await expect.poll(() => phone.safe.drafts ?? '').toContain('still typing');
    // He goes on with the same text when he comes back
    await phone.page.keyboard.type(' this');
    await phone.send('hidden');
    await expect.poll(() => phone.safe.drafts ?? '').toContain('still typing this');
    // The rule of the student: a notebook goes into his library only when he saves it
    expect(JSON.stringify(await savedLibrary(phone.page))).not.toContain('first line');

    // Android closes the app at once, and what lies in localStorage needs some seconds until it is on the disk
    await phone.page.evaluate(() => localStorage.clear());
    await phone.page.close();
    await reopen();
    await notebook(phone);
    if (process.env.SHOTS) await phone.page.screenshot({ path: '/tmp/phone-draft.png' });
    await phone.page.keyboard.type('third line');
    await phone.send('hidden');
    await expect.poll(() => phone.safe.drafts ?? '').toMatch(/first line.*still typing this.*third line/);

    await phone.page.getByRole('button', { name: 'More tools' }).tap();
    await phone.page.getByRole('button', { name: 'Save and PDF' }).tap();
    await phone.page.getByText(/Saved in your downloads/).waitFor();
    await phone.send('hidden');
    await expect.poll(() => phone.safe.drafts).toBeUndefined();
    await expect.poll(() => phone.safe.library ?? '').toContain('still typing this');
  });
});

describe('the player in the Android app', () => {
  it('fills the screen on its side, also when the phone is turned', async () => {
    phone = await openPhone(COURSE);
    const { page } = phone;
    await addFolder(phone);
    await page.getByTestId('fullscreen-button').tap();
    await expect.poll(() => phone.last('fill')).toMatchObject({ on: true, wide: true });
    await turn(page, true);
    await wait(300);
    expect(await isFull(page)).toBe(true);
    // The camera of the phone is on the left. The buttons stay away from it
    await phone.send('edges', { top: 0, right: 0, bottom: 0, left: 40 });
    await showButtons(page);
    const buttons = await page
      .getByTestId('player-controls')
      .getByRole('button')
      .evaluateAll((all) => all.map((el) => el.getBoundingClientRect().left));
    expect(Math.min(...buttons)).toBeGreaterThanOrEqual(40);
    await phone.back();
    await expect.poll(() => phone.last('fill')).toMatchObject({ on: false });
    await turn(page, false);
    await wait(300);
    expect(await isFull(page)).toBe(false);

    await turn(page, true);
    await expect.poll(() => phone.last('fill')).toMatchObject({ on: true, wide: false });
    expect(await isFull(page)).toBe(true);
    await turn(page, false);
    await expect.poll(() => phone.last('fill')).toMatchObject({ on: false });
    expect(await isFull(page)).toBe(false);
  });

  it('changes the real brightness and volume with a finger', async () => {
    phone = await openPhone(COURSE);
    const { page } = phone;
    await addFolder(phone);
    await page.getByTestId('fullscreen-button').tap();
    await turn(page, true);
    await wait(400);
    const fingers = new Fingers(await page.context().newCDPSession(page));
    const swipe = (from: Point, up: number) => fingers.move([[from, [from[0], from[1] - up / 2], [from[0], from[1] - up]]]);
    await swipe([120, 260], 90);
    expect(phone.levels.brightness).toBeGreaterThan(0.6);
    await swipe([724, 160], -90);
    expect(phone.levels.volume).toBeLessThan(0.3);
    // The page itself stays at full volume and brightness
    expect(await page.evaluate(() => window.lecture()!.volume)).toBe(1);
  });

  it('obeys headphones and the lock screen, and stops when the student goes away', async () => {
    phone = await openPhone(COURSE);
    const { page } = phone;
    await addFolder(phone);
    await phone.send('media', { key: 'play' });
    await expect.poll(async () => (await videoNow(page)).playing).toBe(true);
    await phone.send('media', { key: 'next' });
    await expect.poll(() => phone.last('now')).toMatchObject({ title: '02 Percent', playing: true });
    await phone.send('media', { key: 'seek', time: 5 });
    await expect.poll(async () => (await videoNow(page)).time).toBeGreaterThan(5);
    await phone.send('media', { key: 'pause' });
    await expect.poll(() => phone.last('now')).toMatchObject({ playing: false });
  });

  it('shows only the picture in the small window, and everything again afterwards', async () => {
    phone = await openPhone(COURSE);
    const { page } = phone;
    await addFolder(phone);
    await page.getByTestId('play-button').tap();
    const before = (await page.locator('.picture').boundingBox())!;
    await phone.send('small', true);
    await page.setViewportSize({ width: 240, height: 135 });
    await wait(300);
    const seen = await page.evaluate(() => {
      const { left, top, width, height } = window.lecture()!.getBoundingClientRect();
      const others = [...document.querySelectorAll('button, h1, h2, .digital-clock')].filter((el) => el.getBoundingClientRect().width > 0);
      return { box: [left, top, width, height].map(Math.round), others: others.length };
    });
    expect(seen).toEqual({ box: [0, 0, 240, 135], others: 0 });
    expect((await videoNow(page)).playing).toBe(true);
    await phone.send('small', false);
    await turn(page, false);
    await wait(300);
    expect(await page.locator('.picture').boundingBox()).toEqual(before);

    // Android changes the size and says so in any order. The small window is on its side, but nobody has turned the phone
    await page.setViewportSize({ width: 240, height: 135 });
    await wait(100);
    await phone.send('small', true);
    await wait(100);
    await turn(page, false);
    await wait(100);
    await phone.send('small', false);
    await expect.poll(() => isFull(page)).toBe(false);
    await expect.poll(() => page.locator('.picture').boundingBox()).toEqual(before);
  });

  it('asks what should happen when the student leaves the app', async () => {
    phone = await openPhone(COURSE);
    const { page } = phone;
    await addFolder(phone);
    await page.getByTestId('settings-button').tap();
    const sheet = page.getByRole('dialog', { name: 'Speed and settings' });
    await sheet.getByRole('switch', { name: 'Sound goes on with the screen off' }).tap();
    await expect.poll(() => phone.last('wish')).toMatchObject({ window: true, sound: true });
    await phone.restart();
    await expect.poll(() => phone.last('start')).toMatchObject({ window: true, sound: true });
  });
});

describe('the Back button', () => {
  it('closes what is open, goes to the screen before, and leaves the app from the first one', async () => {
    phone = await openPhone(COURSE);
    const { page } = phone;
    await addPlaylist(page);
    await page.getByRole('dialog').waitFor();
    await phone.back();
    await page.getByRole('dialog').waitFor({ state: 'detached' });
    await addFolder(phone);

    await page.getByTestId('settings-button').tap();
    await page.getByRole('dialog', { name: 'Speed and settings' }).waitFor();
    await phone.back();
    await page.getByRole('dialog', { name: 'Speed and settings' }).waitFor({ state: 'detached' });

    await page.getByTestId('fullscreen-button').tap();
    await wait(300);
    await phone.back();
    await expect.poll(() => isFull(page)).toBe(false);

    await showButtons(page);
    await page.getByTestId('enter-notebook-mode-btn').tap();
    await page.getByTestId('notebook').waitFor();
    await phone.back();
    await page.getByTestId('notebook').waitFor({ state: 'detached' });
    expect(phone.last('leave')).toBeUndefined();

    await phone.back();
    await expect.poll(() => page.evaluate(() => location.hash)).toBe('#home');
    expect(phone.last('leave')).toBeUndefined();
    await phone.back();
    await expect.poll(() => phone.last('leave')).toBeTruthy();
  });
});

describe('the app and the other apps of the phone', () => {
  it('a notebook is saved in the downloads and can be opened from there', async () => {
    phone = await openPhone(COURSE);
    const { page } = phone;
    await addFolder(phone);
    await page.getByTestId('enter-notebook-mode-btn').tap();
    await page.getByTestId('notebook').waitFor();
    await page.getByTestId('tool-pen').tap();
    const fingers = new Fingers(await page.context().newCDPSession(page));
    const box = (await page.locator('[data-testid="page-1"] .sheet').boundingBox())!;
    await fingers.move([
      [
        [box.x + 40, box.y + 60],
        [box.x + 200, box.y + 120],
      ],
    ]);
    await page.getByRole('button', { name: 'More tools' }).tap();
    await page.getByRole('button', { name: 'Save and PDF' }).tap();
    await page.getByText(/Saved in your downloads/).waitFor();
    const [file] = phone.saved;
    expect(file).toMatchObject({ name: expect.stringMatching(/\.pdf$/), type: 'application/pdf', isShared: false });
    expect(file.data.subarray(0, 5).toString()).toBe('%PDF-');
    expect(file.data.subarray(-10).toString()).toContain('%%EOF');
    await page.getByRole('button', { name: 'Open', exact: true }).tap();
    await expect.poll(() => phone.last('open')).toMatchObject({ uri: 'content://media/external/downloads/0', type: 'application/pdf' });
  });

  it('Back closes the notebook, and the screen stays full if it was full before', async () => {
    phone = await openPhone(COURSE);
    const { page } = phone;
    await addFolder(phone);
    const notebook = page.getByTestId('notebook');
    await page.getByTestId('enter-notebook-mode-btn').tap();
    await notebook.waitFor();
    expect(await isFull(page)).toBe(true);
    // Android turns the phone to its side now. The whole width of a page is visible then
    const isWhole = () => page.evaluate(() => document.querySelector('.page')!.clientWidth <= document.querySelector('.desk')!.clientWidth);
    expect(await isWhole()).toBe(false);
    await turn(page, true);
    await expect.poll(isWhole).toBe(true);
    await turn(page, false);
    await phone.back();
    await notebook.waitFor({ state: 'detached' });
    expect(await isFull(page)).toBe(false);

    await turn(page, true);
    await expect.poll(() => isFull(page)).toBe(true);
    await showButtons(page);
    await page.getByTestId('enter-notebook-mode-btn').tap();
    await notebook.waitFor();
    await phone.back();
    await notebook.waitFor({ state: 'detached' });
    expect(await isFull(page)).toBe(true);
    await phone.back();
    await expect.poll(() => isFull(page)).toBe(false);
  });

  it('a video that was shared in the YouTube app is added with two taps', async () => {
    phone = await openPhone(COURSE, { setup: (it) => (it.shared = 'Ratio in 10 minutes https://youtu.be/abcdefghijk?si=x1') });
    const { page } = phone;
    await expect.poll(() => page.getByLabel('Links, one in each line').inputValue()).toBe('https://youtu.be/abcdefghijk?si=x1');
    // The keyboard of the phone stays closed: there is nothing to type
    expect(await page.evaluate(() => document.activeElement?.matches('input, textarea'))).toBe(false);
    await page.getByRole('button', { name: 'Add video' }).tap();
    await page.locator('.fake-youtube').waitFor({ state: 'attached' });
    await expect.poll(() => phone.last('now')).toMatchObject({ own: false });
    // Another one, while the app is open already
    await phone.send('shared', 'https://www.youtube.com/watch?v=bcdefghijkl');
    await expect.poll(() => page.getByLabel('Links, one in each line').inputValue()).toBe('https://www.youtube.com/watch?v=bcdefghijkl');
    await phone.back();
    await page.getByRole('dialog').waitFor({ state: 'detached' });
  });

  it('a video that is opened from a chat or a file manager plays at once, and only once in the library', async () => {
    phone = await openPhone(COURSE, { setup: (it) => (it.access = 'all') });
    const { page } = phone;
    await expect.poll(() => phone.last('start')).toBeTruthy();
    await phone.send('opened', [phone.entry('Download/03 Teacher.mp4')]);
    await expect.poll(async () => (await videoNow(page)).playing).toBe(true);
    await expect.poll(() => phone.last('now')).toMatchObject({ title: '03 Teacher', own: true });
    await phone.send('opened', [phone.entry('Download/Telegram/05 Sir writes.mp4')]);
    await expect.poll(() => phone.last('now')).toMatchObject({ title: '05 Sir writes', playing: true });
    await phone.send('opened', [phone.entry('Download/03 Teacher.mp4')]);
    await expect.poll(() => phone.last('now')).toMatchObject({ title: '03 Teacher', playing: true });
    const names = async () => (await savedLibrary(page))?.playlists.map(({ name, videos }) => [name, ...videos.map((video) => video.title)]);
    await expect.poll(names).toEqual([['Opened videos', '03 Teacher', '05 Sir writes']]);
  });

  it('a link from a friend opens his room, and own links lead to the website', async () => {
    phone = await openPhone(COURSE);
    const { page } = phone;
    await expect.poll(() => phone.last('start')).toBeTruthy();
    await phone.send('shared', 'Come and watch! https://shalinchaudhary.me/smart-video-player-pro/#join=ABCD-EFGH');
    await page.getByLabel('Your name').waitFor();
    await page.getByTestId('room-come-in').waitFor();
    await phone.back();
  });

  it('a newer version of the app is offered once, and never again when the student does not want it', async () => {
    phone = await openPhone(COURSE);
    const message = () => phone.page.getByText(/^Version 1\.1\.0 is ready/);
    await phone.page.getByText('New playlist').waitFor();
    await wait(500);
    expect(await message().count()).toBe(0);
    phone.newest = { code: 2, version: '1.1.0', address: 'https://github.com/Shalin-student/smart-video-player-pro/releases/latest' };
    await phone.restart();
    await message().waitFor();
    expect(await phone.page.getByRole('link', { name: 'Get it' }).getAttribute('href')).toBe(phone.newest.address);
    if (process.env.SHOTS) await phone.page.screenshot({ path: '/tmp/phone-newer.png' });
    await phone.page.getByRole('button', { name: 'Not now' }).tap();
    await phone.restart();
    await phone.page.getByText('New playlist').waitFor();
    await wait(500);
    expect(await message().count()).toBe(0);
  });

  it('Android gets what it needs for its daily reminder, and for a long press on the icon', async () => {
    phone = await openPhone(COURSE, { setup: (it) => (it.allowsMessages = false) });
    const { page } = phone;
    await addFolder(phone);
    await page.getByTestId('play-button').tap();
    await wait(2500);
    await phone.back();
    await page.getByTitle('Profile, photo and PIN').tap();
    await page.getByRole('tab', { name: 'Home & theme' }).tap();
    const reminder = page.getByRole('switch', { name: /Remind me every day/ });
    await reminder.tap();
    await expect.poll(() => phone.last('settings')).toBeTruthy();
    expect(await reminder.getAttribute('aria-checked')).toBe('false');
    phone.allowsMessages = true;
    await reminder.tap();
    await page.getByLabel('Time of the reminder').fill('18:30');
    await phone.back();
    await phone.send('hidden');
    const today = new Date().toLocaleDateString('sv');
    await expect.poll(() => phone.last('remind')).toMatchObject({ at: '18:30', day: today, goal: 50, done: 0, streak: 0 });
    const { list } = phone.last('shortcuts') as unknown as { list: { name: string; place: string }[] };
    expect(list).toEqual([{ name: 'SSC Maths', place: expect.stringMatching(/^#player\/.+\/.+/) }]);

    // The shortcut leads back to the lecture
    expect(await page.evaluate(() => location.hash)).toBe('#home');
    await phone.send('go', list[0].place);
    await expect.poll(() => page.evaluate(() => location.hash)).toBe(list[0].place);
    await loaded(page);
  });
});
