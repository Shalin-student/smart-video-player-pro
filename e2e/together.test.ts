import { readFileSync } from 'node:fs';
import type { Page } from 'playwright-core';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { addFolder, type App, inkIn, loaded, openApp, openLecture, openStudio, pickSpeed, pictureBox, videoNow, wait } from './app';
import { startHelper, type TestHelper } from './helper';

let helper: TestHelper;
const apps: App[] = [];
beforeAll(async () => {
  helper = await startHelper();
});
afterAll(() => helper.close());
afterEach(async () => {
  if (process.env.SHOTS)
    for (const [i, { page, errors }] of apps.entries()) {
      await page.screenshot({ path: `/tmp/tg-${i}.png` });
      console.log(i, await page.evaluate(() => window.location.hash), errors);
    }
  for (const { errors } of apps) expect(errors).toEqual([]);
  await Promise.all(apps.splice(0).map((app) => app.close()));
});

async function open(options: Parameters<typeof openApp>[0] = {}): Promise<Page> {
  const app = await openApp({ helper: helper.url, ...options });
  apps.push(app);
  return app.page;
}
/** Opens a room next to the player, and returns its code. */
async function openRoom(page: Page, name: string): Promise<string> {
  await page.locator('.stage').hover();
  await page.getByTestId('together-button').click();
  await page.getByLabel('Your name').fill(name);
  await page.getByTestId('room-open').click();
  await page.getByText('The door is open.').waitFor();
  return (await page.getByTestId('room-code').getAttribute('data-code'))!;
}
async function comeIn(page: Page, name: string, code: string): Promise<void> {
  await page.evaluate((hash) => (window.location.hash = hash), `join=${code}`);
  await page.getByLabel('Your name').fill(name);
  await page.getByTestId('room-come-in').click();
}
async function addLink(page: Page, link: string): Promise<void> {
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('tab', { name: /link/i }).click();
  await page.getByLabel('Links, one in each line').fill(link);
  await page.getByRole('button', { name: 'Add video' }).click();
}
/** How many seconds the second video is ahead of the first one. Both computers have the same clock here. */
async function apart(one: Page, two: Page): Promise<number> {
  const read = (page: Page) =>
    page.evaluate(() => {
      const el = window.lecture()!;
      return { time: el.currentTime, at: Date.now(), rate: el.paused ? 0 : el.playbackRate };
    });
  const [a, b] = await Promise.all([read(one), read(two)]);
  return b.time - a.time - ((b.at - a.at) / 1000) * a.rate;
}

it('two friends watch the same file at the same second', async () => {
  const [asha, ravi] = await Promise.all([open(), open()]);
  await Promise.all([addFolder(asha), addFolder(ravi)]);
  await openLecture(asha, 'Teacher');
  await loaded(asha);
  await wait(300);
  await asha.keyboard.press('k');
  const code = await openRoom(asha, 'Asha');
  await comeIn(ravi, 'Ravi', code);

  // The lecture of the friend who leads opens by itself, though another one was open
  await expect.poll(async () => (await videoNow(ravi)).title).toContain('Teacher');
  await loaded(ravi);
  await asha.locator('.tg-people').getByText('Ravi', { exact: true }).waitFor();

  await asha.locator('.stage').hover();
  await asha.getByTestId('play-button').click();
  await expect.poll(async () => (await videoNow(ravi)).playing).toBe(true);
  await wait(2500);
  const gaps: number[] = [];
  for (let i = 0; i < 6; i++) {
    gaps.push(await apart(asha, ravi));
    await wait(150);
  }
  console.log('Apart:', gaps.map((gap) => `${Math.round(gap * 1000)} ms`).join(', '));
  expect(Math.max(...gaps.map(Math.abs))).toBeLessThan(0.08);
  await expect.poll(() => asha.locator('.tg-tuner-text').textContent()).toMatch(/same picture|ms apart/);

  // The speed and jumps too
  await pickSpeed(asha, 1.5);
  await expect.poll(async () => Math.abs((await videoNow(ravi)).rate - 1.5)).toBeLessThan(0.1);
  await asha.keyboard.press('Escape');
  await asha.keyboard.press('l');
  await wait(1500);
  expect(Math.abs(await apart(asha, ravi))).toBeLessThan(0.12);

  // A pause stops both at the same picture
  await asha.keyboard.press('k');
  await expect.poll(async () => (await videoNow(ravi)).playing).toBe(false);
  await wait(700);
  const [here, there] = [await videoNow(asha), await videoNow(ravi)];
  expect(Math.abs(here.time - there.time)).toBeLessThan(0.02);

  // Only the host leads: a guest cannot play for all, and his pause is his own
  await ravi.keyboard.press('k');
  await ravi.getByText('Only Asha can play and pause').waitFor();
  expect((await videoNow(ravi)).playing).toBe(false);
  await asha.keyboard.press('k');
  await expect.poll(async () => (await videoNow(ravi)).playing).toBe(true);
  await wait(900);
  await ravi.keyboard.press('k');
  await asha.locator('.tg-people').getByText('paused alone').waitFor();
  expect((await videoNow(asha)).playing).toBe(true);
  await ravi.keyboard.press('k');
  await wait(1200);
  expect((await videoNow(ravi)).playing).toBe(true);
  expect(Math.abs(await apart(asha, ravi))).toBeLessThan(0.15);

  // Now everybody may do it
  await asha.getByRole('button', { name: 'Everybody' }).click();
  await ravi.getByText('Everybody in this room.').waitFor();
  await ravi.keyboard.press('k');
  await expect.poll(async () => (await videoNow(asha)).playing).toBe(false);
  await asha.locator('.osd').getByText('Ravi: Pause').waitFor();
  await ravi.keyboard.press('j');
  await wait(600);
  const [after, same] = [await videoNow(asha), await videoNow(ravi)];
  expect(Math.abs(after.time - same.time)).toBeLessThan(0.02);

  // The next lecture of the host opens everywhere
  await openLecture(asha, 'Percent');
  await expect.poll(async () => (await videoNow(ravi)).title).toContain('Percent');
  await expect.poll(async () => (await videoNow(ravi)).playing).toBe(true);

  // One click, and everything is as before
  await ravi.getByTestId('room-leave').click();
  await asha.locator('.tg-people').getByText('Ravi', { exact: true }).waitFor({ state: 'detached' });
  await wait(300);
  await ravi.keyboard.press('k');
  await wait(400);
  expect((await videoNow(asha)).playing).not.toBe((await videoNow(ravi)).playing);
});

it('what a friend draws is on the picture of the others at once', async () => {
  const [asha, ravi] = await Promise.all([open(), open({ viewport: { width: 1100, height: 760 } })]);
  await Promise.all([addFolder(asha), addFolder(ravi)]);
  const code = await openRoom(asha, 'Asha');
  await comeIn(ravi, 'Ravi', code);
  await loaded(ravi);
  await asha.locator('.tg-people').getByText('Ravi', { exact: true }).waitFor();
  await openStudio(asha);
  await asha.getByTestId('tool-pen').click();
  await wait(600);
  if (process.env.SHOTS) await asha.screenshot({ path: '/tmp/tg-studio.png' });
  const box = await pictureBox(asha);
  const at = (x: number, y: number): [number, number] => [box.x + box.width * x, box.y + box.height * y];
  // While the line is being drawn, it grows on the other device
  await asha.mouse.move(...at(0.3, 0.4));
  await asha.mouse.down();
  await asha.mouse.move(...at(0.5, 0.4), { steps: 8 });
  await wait(300);
  const ink = async (from: [number, number], to: [number, number]) => {
    const other = await pictureBox(ravi);
    const place = ([x, y]: [number, number]): [number, number] => [other.x + other.width * x, other.y + other.height * y];
    return inkIn(ravi, '.friends-ink', place(from), place(to));
  };
  expect(await ink([0.35, 0.37], [0.45, 0.43])).toBeGreaterThan(50);
  await asha.mouse.move(...at(0.7, 0.4), { steps: 8 });
  await asha.mouse.up();
  await expect.poll(() => ink([0.6, 0.37], [0.68, 0.43])).toBeGreaterThan(50);
  expect(await ink([0.35, 0.5], [0.68, 0.6])).toBe(0);
  await expect.poll(() => ravi.locator('.friend-pointer').textContent()).toBe('Asha');

  // Undo takes it away there too
  await asha.keyboard.press('Control+z');
  await expect.poll(() => ink([0.35, 0.37], [0.68, 0.43])).toBe(0);
  await asha.keyboard.press('Control+y');
  await expect.poll(() => ink([0.35, 0.37], [0.68, 0.43])).toBeGreaterThan(100);
});

it('chat and reactions reach everybody, and nobody else can read them', async () => {
  const [asha, ravi, meena] = await Promise.all([open(), open(), open({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true })]);
  await Promise.all([asha, ravi, meena].map(addFolder));
  const code = await openRoom(asha, 'Asha');
  await Promise.all([comeIn(ravi, 'Ravi', code), comeIn(meena, 'Meena', code)]);
  for (const page of [asha, ravi, meena]) for (const name of ['Asha', 'Ravi', 'Meena']) await page.locator('.tg-who').getByText(name).waitFor();
  await ravi.getByTestId('room-chat-tab').click();
  await ravi.getByLabel('Message').fill('Can you stop here? I have a question about step 2.');
  await ravi.keyboard.press('Enter');
  // The panel of Asha shows her friends, so a sign on the tab tells her, and Meena reads it on her phone too
  await expect.poll(() => asha.locator('.tg-unread').textContent()).toBe('1');
  await meena.getByTestId('room-chat-tab').click();
  await meena.getByRole('log').getByText('question about step 2').waitFor();
  await meena.getByRole('button', { name: 'React with 👍' }).click();
  await asha.locator('.tg-fly').getByText('Meena').waitFor();
  await ravi.locator('.tg-fly').getByText('Meena').waitFor();
  // Without the panel, a message comes onto the picture for a moment
  await asha.getByRole('button', { name: 'Close the panel' }).click();
  await ravi.getByLabel('Message').fill('Thank you!');
  await ravi.keyboard.press('Enter');
  await asha.locator('.tg-bubble').getByText('Thank you!').waitFor();
  expect(helper.seen.length).toBeGreaterThan(3);
  expect(helper.seen.join('')).not.toMatch(/Ravi|question|Thank you|candidate/);

  // The host takes somebody out. He cannot come back with the code
  await asha.getByTestId('room-chip').click();
  await asha.getByRole('button', { name: 'Remove Meena' }).click();
  await meena.getByText('You are not in this room any more.').waitFor();
  await expect.poll(() => ravi.getByTestId('room-chip').getAttribute('title')).toBe('2 watch together');
});

it('finds friends again after the host has loaded his page again', async () => {
  const [asha, ravi] = await Promise.all([open(), open()]);
  await Promise.all([addFolder(asha), addFolder(ravi)]);
  const code = await openRoom(asha, 'Asha');
  await comeIn(ravi, 'Ravi', code);
  await ravi.locator('.tg-who').getByText('Asha').waitFor();
  await asha.reload();
  await ravi.getByText('Looking for it…').waitFor();
  await asha.getByTestId('room-chip').waitFor();
  await expect.poll(() => ravi.getByTestId('room-chip').getAttribute('title'), { timeout: 20_000 }).toBe('2 watch together');
  await expect.poll(() => asha.getByTestId('room-chip').getAttribute('title'), { timeout: 5000 }).toBe('2 watch together');
  // Nobody has to type anything again, and the lecture is the same
  await loaded(asha);
  await asha.locator('.stage').hover();
  await asha.getByTestId('play-button').click();
  await expect.poll(async () => (await videoNow(ravi)).playing, { timeout: 5000 }).toBe(true);
});

it('works with a text for each friend when no helper can be reached', async () => {
  const [asha, ravi] = await Promise.all([open({ helper: 'ws://127.0.0.1:9/' }), open({ helper: 'ws://127.0.0.1:9/' })]);
  await Promise.all([addFolder(asha), addFolder(ravi)]);
  await asha.locator('.stage').hover();
  await asha.getByTestId('together-button').click();
  await asha.getByLabel('Your name').fill('Asha');
  await asha.getByTestId('room-open').click();
  await asha.getByText('No helper answers.').waitFor({ timeout: 15_000 });
  await asha.getByRole('button', { name: 'Write an invite' }).click();
  const invite = await asha.getByLabel('Invite', { exact: true }).inputValue();
  expect(invite.length).toBeLessThan(1500);
  await ravi.evaluate((hash) => (window.location.hash = hash), invite.slice(invite.indexOf('#') + 1));
  await ravi.getByLabel('Your name').fill('Ravi');
  await ravi.getByTestId('room-come-in').click();
  const answer = await ravi.getByLabel('Your answer').inputValue();
  await asha.getByLabel('Answer of your friend').fill('Hello, this is no answer');
  await asha.getByRole('button', { name: 'Connect' }).click();
  await asha.getByText('This is not an answer').waitFor();
  await asha.getByLabel('Answer of your friend').fill(`Here it is:\n${answer}\nSee you!`);
  await asha.getByRole('button', { name: 'Connect' }).click();
  await asha.locator('.tg-who').getByText('Ravi').waitFor();
  await ravi.locator('.tg-who').getByText('Asha').waitFor();
});

it('goes on through the helper when two networks do not let their devices meet', async () => {
  const [asha, ravi] = await Promise.all([
    open(),
    open({ before: () => (RTCPeerConnection.prototype.setRemoteDescription = () => new Promise<void>(() => {})) }),
  ]);
  await Promise.all([addFolder(asha), addFolder(ravi)]);
  const code = await openRoom(asha, 'Asha');
  await comeIn(ravi, 'Ravi', code);
  await asha.locator('.tg-who').getByText('through the helper').waitFor({ timeout: 25_000 });
  await openLecture(asha, 'Teacher');
  await expect.poll(async () => (await videoNow(ravi)).playing, { timeout: 5000 }).toBe(true);
  await wait(3500);
  const gap = await apart(asha, ravi);
  console.log(`Apart, through the helper: ${Math.round(gap * 1000)} ms`);
  expect(Math.abs(gap)).toBeLessThan(0.15);
});

it('helps a friend who does not have the video', async () => {
  const [asha, ravi] = await Promise.all([open(), open({ files: ['02 Percent.mp4'] })]);
  await addFolder(asha);
  const code = await openRoom(asha, 'Asha');
  await comeIn(ravi, 'Ravi', code);
  await ravi.getByText('This video is not in your library.').waitFor();
  await asha.locator('.tg-who').getByText('looks for the lecture').waitFor();
  // He has it under another name. That is no problem: it is as large as the one of Asha
  await ravi.evaluate(() => Object.assign(window, { showOpenFilePicker: undefined }));
  const chooser = ravi.waitForEvent('filechooser');
  await ravi.getByTestId('room-choose-file').click();
  await (
    await chooser
  ).setFiles({ name: 'WhatsApp Video 7.mp4', mimeType: 'video/mp4', buffer: readFileSync(new URL('./lectures/01 Ratio.mp4', import.meta.url)) });
  await loaded(ravi);
  await asha.locator('.tg-who').getByText('in time').waitFor();
  await asha.locator('.stage').hover();
  await asha.getByTestId('play-button').click();
  await expect.poll(async () => (await videoNow(ravi)).playing, { timeout: 5000 }).toBe(true);

  // A YouTube video needs one click, and the next ones come by themselves
  await asha.keyboard.press('k');
  await addLink(asha, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  await ravi.getByTestId('room-add-link').click();
  await asha.locator('.tg-who').getByText('in time').waitFor();
  await asha.getByRole('button', { name: 'Play', exact: true }).first().click();
  await expect
    .poll(() => ravi.evaluate(() => (window as unknown as { youTubePlayer: { getPlayerState(): number } }).youTubePlayer.getPlayerState()))
    .toBe(1);
});
