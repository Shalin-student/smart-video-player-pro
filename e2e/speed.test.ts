import { afterEach, describe, expect, it } from 'vitest';
import { addFolder, type App, loaded, openApp, openLecture, openSpeedMenu, pickSpeed, recordSpeed, videoNow, wait } from './app';

let app: App;
afterEach(async () => {
  const { errors } = app;
  await app.close();
  expect(errors).toEqual([]);
});

const start = async () => {
  app = await openApp();
  await addFolder(app.page);
  return app.page;
};
const onlyRates = (list: { rate: number }[]) => [...new Set(list.map((entry) => entry.rate))];

describe('the chosen speed stays', () => {
  it('while playing, jumping, pausing and going to the next lecture', async () => {
    const page = await start();
    await openLecture(page, 'Teacher');
    const speeds = await recordSpeed(page);
    await pickSpeed(page, 1.5);
    await speeds();
    await wait(800);
    for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight');
    await page.keyboard.press('j');
    for (let i = 0; i < 3; i++) {
      await page.keyboard.press('k');
      await wait(120);
      await page.keyboard.press('k');
      await wait(200);
    }
    await page.keyboard.press('p');
    await wait(1500);
    expect(await videoNow(page)).toMatchObject({ title: '02 Percent', playing: true, rate: 1.5 });
    expect(onlyRates(await speeds())).toEqual([1.5]);
  });

  it('in the mini player, in fullscreen and after a new start', async () => {
    const page = await start();
    await openLecture(page, 'Teacher');
    await pickSpeed(page, 1.75);
    const speeds = await recordSpeed(page);
    await page.keyboard.press('f');
    await wait(600);
    await page.keyboard.press(' ');
    await page.getByRole('button', { name: 'Play', exact: true }).first().waitFor();
    await page.keyboard.press(' ');
    await wait(500);
    await page.evaluate(() => document.exitFullscreen());
    await page.keyboard.press('Alt+2');
    await wait(900);
    expect(await videoNow(page)).toMatchObject({ playing: true, rate: 1.75 });
    expect(onlyRates(await speeds())).toEqual([1.75]);

    await page.keyboard.press('Alt+1');
    await page.reload();
    await loaded(page);
    expect(await videoNow(page)).toMatchObject({ playing: false, rate: 1.75 });
    await page.keyboard.press(' ');
    await wait(500);
    expect(await videoNow(page)).toMatchObject({ playing: true, rate: 1.75 });
  });

  it('when something else changes it', async () => {
    const page = await start();
    await openLecture(page, 'Teacher');
    await pickSpeed(page, 1.25);
    await page.evaluate(() => {
      document.querySelector('video')!.playbackRate = 1;
    });
    await wait(200);
    expect((await videoNow(page)).rate).toBe(1.25);
  });

  it('with fast key presses', async () => {
    const page = await start();
    await openLecture(page, 'Teacher');
    await pickSpeed(page, 1);
    for (let i = 0; i < 6; i++) await page.keyboard.press('Shift+Period');
    await wait(150);
    expect((await videoNow(page)).rate).toBe(2.5);
    for (let i = 0; i < 3; i++) await page.keyboard.press('Shift+Comma');
    await wait(150);
    expect((await videoNow(page)).rate).toBe(1.75);
  });
});

describe('Space', () => {
  it('always means play or pause, also after a click on a button', async () => {
    const page = await start();
    await openLecture(page, 'Teacher');
    await pickSpeed(page, 1);
    await page.keyboard.press('Shift+Period');
    await page.keyboard.press('Shift+Period');
    await page.keyboard.press(' ');
    await wait(200);
    expect(await videoNow(page)).toMatchObject({ playing: false, rate: 1.5 });
    await page.keyboard.press(' ');
    await wait(200);
    expect(await videoNow(page)).toMatchObject({ playing: true, rate: 1.5 });
  });

  it('means play or pause also on a busy computer, where the clicked button keeps the focus for a while', async () => {
    const page = await start();
    await openLecture(page, 'Teacher');
    await page.evaluate(() => {
      const real = window.setTimeout.bind(window);
      window.setTimeout = ((run: () => void, ms = 0) => real(run, ms < 20 ? 3000 : ms)) as typeof window.setTimeout;
    });
    await pickSpeed(page, 1);
    await page.keyboard.press('Shift+Period');
    await page.keyboard.press('Shift+Period');
    expect(await page.evaluate(() => document.activeElement?.textContent)).toBe('1×');
    await page.keyboard.press(' ');
    await wait(200);
    expect(await videoNow(page)).toMatchObject({ playing: false, rate: 1.5 });
    // A button that was reached with Tab keeps its own Space
    const menu = page.getByRole('dialog', { name: 'Speed and settings' });
    expect(await menu.isVisible()).toBe(true);
    await page.getByTestId('speed-button').focus();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press(' ');
    await menu.waitFor({ state: 'detached' });
    expect((await videoNow(page)).playing).toBe(false);
  });

  it('plays at 2x while it is held and then goes back', async () => {
    const page = await start();
    await openLecture(page, 'Teacher');
    await pickSpeed(page, 1.25);
    await page.keyboard.press('Escape');
    await page.keyboard.down(' ');
    await wait(700);
    expect(await videoNow(page)).toMatchObject({ playing: true, rate: 2 });
    // A click on another control while Space is down must not leave it at 2x
    await openSpeedMenu(page);
    await page.keyboard.up(' ');
    await wait(300);
    expect(await videoNow(page)).toMatchObject({ playing: true, rate: 1.25 });
  });
});

describe('next lecture', () => {
  it('Next plays at once', async () => {
    const page = await start();
    await page.keyboard.press(' ');
    await wait(300);
    await page.locator('.stage').hover();
    await page.getByTestId('next-button').click();
    await wait(900);
    expect(await videoNow(page)).toMatchObject({ title: '02 Percent', playing: true });
  });

  it('Auto-play starts the next lecture at the end', async () => {
    const page = await start();
    await pickSpeed(page, 4);
    await page.keyboard.press('Escape');
    await page.keyboard.press(' ');
    await expect.poll(async () => (await videoNow(page)).title, { timeout: 12_000 }).toBe('02 Percent');
    await wait(600);
    expect(await videoNow(page)).toMatchObject({ playing: true, rate: 4 });
    expect(await page.locator('.lectures').getByText('1/3 done').count()).toBe(1);
  });

  it('stays on the finished lecture when Auto-play is off', async () => {
    const page = await start();
    await pickSpeed(page, 4);
    await page.getByRole('switch', { name: 'Auto-play next' }).click();
    await page.keyboard.press('Escape');
    await page.keyboard.press(' ');
    await wait(6000);
    expect(await videoNow(page)).toMatchObject({ title: '01 Ratio', playing: false });
  });

  it('renaming the playlist does not stop the video', async () => {
    const page = await start();
    await openLecture(page, 'Teacher');
    await wait(500);
    await page.keyboard.press('Alt+2');
    await page.getByRole('button', { name: 'Edit: SSC Maths' }).click();
    await page.getByLabel('Name', { exact: true }).fill('SSC Maths 2027');
    await page.getByRole('button', { name: /^save/i }).click();
    await wait(500);
    expect((await videoNow(page)).playing).toBe(true);
  });
});
