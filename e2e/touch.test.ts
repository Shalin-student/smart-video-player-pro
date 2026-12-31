import type { Page } from 'playwright-core';
import { afterEach, describe, expect, it } from 'vitest';
import { addFolder, type App, inkIn, loaded, openApp, type Point, pointOn, videoNow, wait } from './app';
import { Fingers } from './fingers';

let app: App;
afterEach(async () => {
  const { errors } = app;
  await app.close();
  expect(errors).toEqual([]);
});

const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 };
const PHONE_SIDEWAYS = { ...PHONE, viewport: { width: 844, height: 390 } };
const TABLET = { viewport: { width: 1180, height: 820 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 };
const PAGE = '[data-testid="page-1"] .sheet';

const start = async (device: typeof PHONE): Promise<{ page: Page; fingers: Fingers }> => {
  app = await openApp(device);
  const { page, context } = app;
  await addFolder(page);
  await loaded(page);
  return { page, fingers: new Fingers(await context.newCDPSession(page)) };
};
const openNotebook = async (page: Page) => {
  await page.getByTestId('enter-notebook-mode-btn').tap();
  await page.getByTestId('notebook').waitFor();
  await wait(400);
};

describe('the player on a phone', () => {
  it('has its buttons on the picture: previous, play, next, board, notebook, captions, settings and fullscreen', async () => {
    const { page } = await start(PHONE);
    const player = page.getByTestId('player-controls');
    const names = await player.getByRole('button').evaluateAll((all) => all.map((el) => el.getAttribute('aria-label')));
    expect(names).toEqual(['Cut for the notebook', 'Notebook', 'Captions', 'Settings', 'Previous lecture', 'Play', 'Next lecture', 'Fullscreen']);
    expect(await page.getByText(/continue at/i).count()).toBe(0);
    // Play is in the middle of the picture
    const [picture, play] = [(await page.locator('.picture').boundingBox())!, (await page.getByTestId('play-button').boundingBox())!];
    expect(Math.abs(play.x + play.width / 2 - picture.x - picture.width / 2)).toBeLessThan(2);
    expect(Math.abs(play.y + play.height / 2 - picture.y - picture.height / 2)).toBeLessThan(2);

    await page.getByTestId('play-button').tap();
    await wait(500);
    expect((await videoNow(page)).playing).toBe(true);
    await page.getByTestId('next-button').tap();
    await wait(900);
    expect(await videoNow(page)).toMatchObject({ title: '02 Percent', playing: true });
    expect(await page.locator('.lecture').first().getAttribute('class')).not.toContain('is-done');
    // The buttons go away by themselves, and a tap brings them back
    await expect.poll(() => player.getAttribute('class'), { timeout: 5000 }).toContain('is-hidden');
    await page.locator('.picture').tap({ position: { x: 60, y: 60 } });
    await expect.poll(() => player.getAttribute('class')).not.toContain('is-hidden');
    await page.getByTestId('play-button').tap();
    await wait(300);
    expect((await videoNow(page)).playing).toBe(false);
  });

  it('has its settings in a sheet that comes up from the bottom', async () => {
    const { page } = await start(PHONE);
    await page.getByTestId('settings-button').tap();
    const sheet = page.getByRole('dialog', { name: 'Speed and settings' });
    await sheet.getByRole('button', { name: /^Speed/ }).tap();
    await sheet.getByTestId('speed-opt-1.5').tap();
    expect((await videoNow(page)).rate).toBe(1.5);
    await sheet.getByRole('button', { name: 'Settings', exact: true }).tap();
    expect(await sheet.getByRole('button', { name: /^Speed/ }).textContent()).toContain('1.5×');
    await sheet.getByRole('button', { name: /^Captions/ }).tap();
    await sheet.getByRole('switch', { name: 'Captions' }).waitFor();
    await sheet.getByRole('button', { name: 'Settings', exact: true }).tap();
    await sheet.getByRole('button', { name: /^Repeat/ }).tap();
    expect(await sheet.getByRole('button', { name: /^Repeat/ }).textContent()).toContain('Off');
    // Without repeat there is nothing before the first lecture
    expect(await page.getByRole('button', { name: 'Previous lecture' }).isDisabled()).toBe(true);
    expect(await page.getByRole('button', { name: 'Next lecture' }).isDisabled()).toBe(false);
    await sheet.getByTestId('smart-adaptive-toggle').tap();
    expect(await sheet.getByRole('button', { name: /^Speed/ }).textContent()).toContain('Auto');
    await sheet.getByRole('button', { name: 'Timer' }).tap();
    await sheet.waitFor({ state: 'detached' });
    await page.getByRole('complementary', { name: 'Study tools' }).waitFor();
  });

  it.each([
    ['upright', PHONE],
    ['sideways', PHONE_SIDEWAYS],
  ])('leads to the drawing tools with one tap in fullscreen, held %s', async (_, device) => {
    const { page } = await start(device);
    await page.getByTestId('play-button').tap();
    await wait(600);
    await page.getByTestId('fullscreen-button').tap();
    await wait(600);
    // The buttons may have gone by now: a tap brings them back
    if ((await page.getByTestId('player-controls').getAttribute('class'))!.includes('is-hidden')) {
      await page.locator('.picture').tap({ position: { x: 60, y: 60 } });
      await wait(400);
    }
    await page.getByTestId('play-button').tap();
    await page.getByRole('button', { name: 'Write on the video' }).tap({ timeout: 4000 }); // No other button may lie on it
    await page.getByTestId('tool-pen').first().waitFor();
  });
});

describe('fingers on the video', () => {
  it('two quick taps jump 10 seconds, a long press plays at 2x', async () => {
    const { page, fingers } = await start(PHONE);
    await page.locator('.lectures').getByText('Teacher', { exact: true }).tap();
    await wait(1200);
    const box = (await page.locator('.picture').boundingBox())!;
    const right: Point = [box.x + box.width * 0.88, box.y + box.height * 0.4];
    const before = (await videoNow(page)).time;
    await fingers.tap(right);
    await wait(60);
    await fingers.tap(right);
    await wait(200);
    expect((await videoNow(page)).time).toBeGreaterThan(before + 9);
    await wait(500);
    await fingers.hold(right, 700, async () => {
      expect((await videoNow(page)).rate).toBe(2);
    });
    await wait(200);
    expect(await videoNow(page)).toMatchObject({ playing: true, rate: 1 });
  });
});

describe('fingers and pens in the notebook', () => {
  it('one finger draws, two fingers move and enlarge the page and leave no dots', async () => {
    const { page, fingers } = await start(TABLET);
    await openNotebook(page);
    await page.getByTestId('tool-pen').tap();
    await wait(200);
    let at = await pointOn(page, PAGE, 1480);
    await fingers.move([[at(300, 200), at(500, 300), at(700, 200)]]);
    await wait(150);
    expect(await inkIn(page, PAGE, at(290, 190), at(710, 310))).toBeGreaterThan(300);

    await page.getByTestId('add-page').click();
    await page.getByRole('button', { name: 'Page 1' }).first().click();
    await wait(400);
    await fingers.move([
      [at(400, 700), at(400, 450)],
      [at(800, 700), at(800, 450)],
    ]);
    await wait(200);
    const top = await page.getByTestId('desk').evaluate((el) => el.scrollTop);
    expect(top).toBeGreaterThan(100);
    at = await pointOn(page, PAGE, 1480);
    expect(await inkIn(page, PAGE, at(350, 420), at(850, 720))).toBe(0);

    const width = async () => (await page.locator(PAGE).boundingBox())!.width;
    const before = await width();
    await fingers.move([
      [
        [500, 400],
        [350, 400],
      ],
      [
        [650, 400],
        [800, 400],
      ],
    ]);
    await wait(300);
    expect(await width()).toBeGreaterThan(before * 1.5);
  });

  it('after a pen was used, the hand on the screen only moves the page', async () => {
    const { page, fingers } = await start(TABLET);
    await openNotebook(page);
    await page.getByTestId('tool-pen').tap();
    await wait(200);
    let at = await pointOn(page, PAGE, 1480);
    const cdp = await app.context.newCDPSession(page);
    const pen = (type: 'mousePressed' | 'mouseMoved' | 'mouseReleased', [x, y]: Point, force: number) =>
      cdp.send('Input.dispatchMouseEvent', {
        type,
        x,
        y,
        button: 'left',
        buttons: type === 'mouseReleased' ? 0 : 1,
        clickCount: 1,
        pointerType: 'pen',
        force,
      });
    await pen('mousePressed', at(300, 200), 0.2);
    for (let i = 1; i <= 20; i++) await pen('mouseMoved', at(300 + i * 20, 200), 0.2 + i * 0.04);
    await pen('mouseReleased', at(700, 200), 0);
    await wait(150);
    const thin = await inkIn(page, PAGE, at(330, 180), at(390, 220));
    const thick = await inkIn(page, PAGE, at(630, 180), at(690, 220));
    expect(thin).toBeGreaterThan(20);
    expect(thick).toBeGreaterThan(thin * 1.3);

    await wait(700); // a touch at the same time as the pen is ignored completely
    await fingers.move([[at(400, 700), at(400, 450)]]);
    await wait(500);
    expect(await page.getByTestId('desk').evaluate((el) => el.scrollTop)).toBeGreaterThan(60);
    at = await pointOn(page, PAGE, 1480);
    expect(await inkIn(page, PAGE, at(350, 420), at(450, 720))).toBe(0);
  });

  it('a tap places the cursor and opens the keyboard', async () => {
    const { page, fingers } = await start(PHONE_SIDEWAYS);
    await openNotebook(page);
    expect(await page.evaluate(() => document.activeElement?.tagName)).not.toBe('TEXTAREA');
    const at = await pointOn(page, PAGE, 1480);
    await fingers.tap(at(300, 240));
    expect(await page.evaluate(() => document.activeElement?.tagName)).toBe('TEXTAREA');
    await page.keyboard.type('On the phone');
    await page.keyboard.press('Enter');
    await wait(200);
    expect(await inkIn(page, PAGE, at(290, 240), at(480, 276))).toBeGreaterThan(200);
  });
});

/* Chrome goes on with a quick movement, and the next tap only ended it: the button under the finger heard nothing. See src/app/ownTouch.ts */
describe('a tap right after a quick finger', () => {
  /** The finger is still fast when it leaves the screen. */
  const swipe = async (fingers: Fingers, [x, y]: Point, [dx, dy]: Point) => {
    await fingers.move([
      [
        [x, y],
        [x + dx, y + dy],
      ],
    ]);
    await wait(150);
  };
  /** One tap on a tool switches it on. */
  const tapOn = async (page: Page, tool: string) => {
    await page.getByTestId(tool).first().tap();
    await expect.poll(() => page.getByTestId(tool).first().getAttribute('data-active'), { timeout: 1500 }).toBe('');
  };

  it('reaches the tools and the small video in the notebook', async () => {
    const { page, fingers } = await start(PHONE_SIDEWAYS);
    await openNotebook(page);
    const at = await pointOn(page, PAGE, 1480);
    // The paper is moved
    await swipe(fingers, at(500, 500), [0, -120]);
    await tapOn(page, 'tool-pen');
    // A line is drawn
    await swipe(fingers, [360, 200], [150, 40]);
    await tapOn(page, 'tool-eraser');
    // The small video is moved
    const small = (await page.locator('.picture.is-pip').boundingBox())!;
    await swipe(fingers, [small.x + small.width / 2, small.y + small.height / 2], [-90, -30]);
    const { playing } = await videoNow(page);
    await page.getByTestId('nb-pip-play-pause').tap();
    await expect.poll(async () => (await videoNow(page)).playing, { timeout: 1500 }).toBe(!playing);
  });

  it('reaches the buttons of the player, and the tools on the paused video', async () => {
    const { page, fingers } = await start(PHONE_SIDEWAYS);
    await page.getByTestId('fullscreen-button').tap();
    await wait(600);
    const show = async () => {
      if (!(await page.getByTestId('player-controls').getAttribute('class'))!.includes('is-hidden')) return;
      await fingers.tap([60, 60]);
      await wait(350);
    };
    // Louder with a finger on the right side
    await show();
    await swipe(fingers, [700, 220], [0, -90]);
    await show();
    await page.getByTestId('play-button').tap();
    await expect.poll(async () => (await videoNow(page)).playing, { timeout: 1500 }).toBe(true);
    // Another place on the seek bar
    await show();
    const bar = (await page.locator('.timeline').boundingBox())!;
    await swipe(fingers, [bar.x + bar.width * 0.2, bar.y + bar.height / 2], [bar.width * 0.2, 0]);
    await page.getByTestId('play-button').tap();
    await expect.poll(async () => (await videoNow(page)).playing, { timeout: 1500 }).toBe(false);
    // A line on the paused video
    await show();
    await page.getByRole('button', { name: 'Write on the video' }).tap();
    await tapOn(page, 'tool-pen');
    await wait(700);
    await swipe(fingers, [380, 190], [130, 40]);
    await tapOn(page, 'tool-eraser');
  });

  it('reaches the buttons of the universe', async () => {
    const { page, fingers } = await start(PHONE);
    await page.evaluate(() => (window.location.hash = 'universe'));
    await page.getByTestId('universe').waitFor();
    await wait(1500);
    const help = page.getByRole('button', { name: 'What the stars mean' });
    await swipe(fingers, [200, 430], [-120, 60]);
    const before = await help.getAttribute('aria-expanded');
    await help.tap();
    await expect.poll(() => help.getAttribute('aria-expanded'), { timeout: 1500 }).not.toBe(before);
  });
});
