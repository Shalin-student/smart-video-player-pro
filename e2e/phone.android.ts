import { existsSync } from 'node:fs';
import type { Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it, onTestFailed } from 'vitest';
import { loaded, realSpeed, rememberVideos, videoNow, wait } from './app';
import {
  adb,
  android,
  APP,
  askQuietly,
  diary,
  endDevice,
  findVideos,
  linesOf,
  pageOfApp,
  pageProcess,
  picture,
  putLecture,
  putLongLecture,
  quiet,
  restartApp,
  shell,
  startApp,
  tapOn,
  touch,
  volumeNow,
  watch,
} from './device';

/*
 * The finished app on a real Android. The tests follow each other like a student who installs the app and uses it for the first time.
 * They need the version for tests: cd android && ./gradlew assembleCheck
 */
const APK = 'android/app/build/outputs/apk/check/app-check.apk';
/** The real one, if it has a signature. It does not let anybody look into its page. */
const REAL = 'android/app/build/outputs/apk/release/app-release.apk';
let page: Page;
/** How large the screen is. A test may change it for a while. */
let size = '';

beforeAll(async () => {
  adb('root');
  await wait(3000);
  adb('wait-for-device');
  for (const setting of ['window_animation_scale', 'transition_animation_scale', 'animator_duration_scale'])
    shell(`settings put global ${setting} 0`);
  shell('settings put system accelerometer_rotation 1');
  // An old WebView (113) gets a font from the Google services and holds on to them. When they update themselves on a new phone, Android
  // closes every app that does this. Newer ones let go of it
  console.log(quiet('pm disable com.google.android.gms'));
  // The computer has a keyboard, a phone has none
  shell('settings put secure show_ime_with_hard_keyboard 1');
  // Android explains once how to leave fullscreen
  shell('settings put secure immersive_mode_confirmations confirmed');
  putLecture('01 Ratio.mp4', 'Movies/SSC Maths/Ch 1/01 Ratio.mp4');
  putLecture('02 Percent.mp4', 'Movies/SSC Maths/Ch 2/02 Percent.mp4');
  putLecture('03 Teacher.mp4', 'Movies/SSC Maths/Ch 2/03 Teacher.mp4');
  putLecture('03 Teacher.srt', 'Movies/SSC Maths/Ch 2/03 Teacher.srt');
  putLecture('05 Sir writes.mp4', 'Download/Sir writes.mp4');
  putLongLecture('03 Teacher.mp4', 'Movies/Long/Very long.mp4', 3_000_000_000);
  await findVideos();
  console.log(shell('ls -laR /sdcard/Movies /sdcard/Download'));
  const override = (what: string) => /Override \w+: (\S+)/.exec(shell(`wm ${what}`))?.[1] ?? 'reset';
  size = `wm size ${override('size')}; wm density ${override('density')}`;
  console.log(adb('install', '-r', `${process.cwd()}/${APK}`));
  console.log(shell('dumpsys webviewupdate | head -12'));
});
afterAll(async () => {
  console.log(diary(/ANR in|FATAL|Reason: /));
  await endDevice();
});

const open = async (): Promise<Page> => {
  const opened = await restartApp();
  await watch(opened);
  return opened;
};
/** What the phone shows when a test fails. After that, the app is opened again, so that the next test does not fail for the same reason. */
const look = (name: string) =>
  onTestFailed(async () => {
    picture(`failed-${name}`);
    console.log(diary());
    const state = `JSON.stringify({
      place: location.hash, classes: document.documentElement.className, text: document.getElementById('root').innerText.slice(0, 300),
      size: [innerWidth, innerHeight, document.documentElement.scrollWidth], view: [visualViewport.width, visualViewport.offsetLeft, visualViewport.scale],
      window: document.querySelector('[role=dialog]')?.getBoundingClientRect(),
      outside: [...document.querySelectorAll('body *')].filter((el) => el.getBoundingClientRect().right > innerWidth + 1).slice(0, 12)
        .map((el) => el.tagName + '.' + el.className + ' ' + Math.round(el.getBoundingClientRect().right)),
    })`;
    console.log(await askQuietly<string>(state).catch(String));
    shell(`${size}; settings put system user_rotation 0; settings put system accelerometer_rotation 1`);
    await endDevice();
    page = await open();
  });
const say = (name: string) => page.getByRole('button', { name });
/** The app has just been opened, and now its first course. */
const openCourse = async () => {
  page = await open();
  const isOpen = () => page.evaluate(() => location.hash.startsWith('#player'));
  for (let tries = 0; tries < 4 && !(await isOpen()); tries++) {
    await touch(say('Open SSC Maths').first());
    await wait(700);
  }
  await loaded(page);
};
/** The same, if no course is open any more. */
const stayInCourse = async () => {
  if (!(await page.getByTestId('player-controls').isVisible())) await openCourse();
};
/** The buttons on the picture go away by themselves. */
const showButtons = async () => {
  const isHidden = async () => (await page.getByTestId('player-controls').getAttribute('class'))!.includes('is-hidden');
  if (await isHidden()) await touch(page.locator('.picture'), { x: 60, y: 60 });
  await expect.poll(isHidden).toBe(false);
};
/** Opens the longest lecture of the course and plays it. It starts again at its end, so that nothing else comes in between. */
const play = async () => {
  if (!(await page.locator('.lecture.is-active').getByText('Teacher').isVisible()))
    await touch(page.locator('.lectures').getByText('Teacher', { exact: true }));
  await loaded(page);
  await page.evaluate(() => (window.lecture()!.loop = true));
  for (let tries = 0; tries < 4 && !(await videoNow(page)).playing; tries++) {
    await showButtons();
    if (!(await videoNow(page)).playing) await touch(page.getByTestId('play-button'));
    await wait(700);
  }
  expect((await videoNow(page)).playing).toBe(true);
};

describe(`the app on Android ${android}`, () => {
  it('starts without internet', async () => {
    look('start');
    shell('svc wifi disable; svc data disable');
    shell('logcat -c');
    console.log(startApp());
    page = await pageOfApp();
    await page
      .getByRole('button', { name: /add playlist/i })
      .first()
      .waitFor();
    await wait(1500);
    picture('1-start');
    console.log(
      await page.evaluate(() => [
        navigator.userAgent,
        `${innerWidth}x${innerHeight}`,
        devicePixelRatio,
        ...['(pointer: coarse)', '(hover: none)', '(any-pointer: fine)'].filter((query) => matchMedia(query).matches),
      ])
    );
    shell('svc wifi enable; svc data enable');
  });

  it('asks for the videos of the phone, and shows them in their folders', async () => {
    look('videos');
    await watch(page);
    await touch(page.getByRole('button', { name: /add playlist/i }).first());
    await touch(say('Show my videos'));
    await wait(1500);
    picture('2-permission');
    await tapOn(/^Allow( all)?\|/i);
    await page.locator('.phone-shelf').first().waitFor();
    await wait(1500);
    picture('3-folders');
    expect(await page.locator('.phone-shelf b').allTextContents()).toEqual(expect.arrayContaining(['SSC Maths', 'Long', 'Download']));
    // Their pictures are made by Android
    await expect
      .poll(() => page.locator('.phone-shelf img').evaluateAll((all) => all.filter((img) => (img as HTMLImageElement).naturalWidth > 0).length))
      .toBeGreaterThanOrEqual(2);
  });

  it('has everything that the app needs from Android', async () => {
    const found = await page.evaluate(async () => ({
      copies: await navigator.clipboard.writeText('a code').then(() => true, String),
      picture: typeof VideoDecoder === 'function',
      sound: typeof AudioDecoder === 'function',
      canvas: typeof OffscreenCanvas === 'function',
      friends: typeof RTCPeerConnection === 'function',
      stored: await navigator.storage.estimate().then(({ quota = 0 }) => quota > 1e8),
      locks: 'locks' in navigator,
    }));
    console.log(found);
    expect(found).toEqual({ copies: true, picture: true, sound: true, canvas: true, friends: true, stored: true, locks: true });
  });

  it('plays a course from where it lies', async () => {
    look('play');
    await touch(page.locator('.phone-shelf-add').filter({ hasText: 'SSC Maths' }));
    await loaded(page);
    await wait(800);
    picture('4-player');
    await touch(page.getByTestId('play-button'));
    await expect.poll(async () => (await videoNow(page)).time).toBeGreaterThan(2);
    console.log('real speed', await realSpeed(page, 3000));
    expect(await page.evaluate(() => window.lecture()!.currentSrc)).toContain('/~file/');
  });

  it('plays a file of 3 GB, also from its end', async () => {
    look('long');
    await endDevice();
    shell(`am force-stop ${APP}`);
    startApp();
    const tap = (what: string) => `
      await new Promise((done) => {
        const look = () => {
          const button = [...document.querySelectorAll('button')].find((one) => one.innerText.includes('${what}'));
          button ? done(button.click()) : setTimeout(look, 100);
        };
        look();
      });`;
    await expect.poll(() => askQuietly<number>('document.querySelectorAll("button").length').catch(() => 0)).toBeGreaterThan(3);
    await askQuietly(`(${rememberVideos.toString()})()`);
    await askQuietly(`(async () => { ${tap('Add playlist')} ${tap('Long')} })()`);
    await expect.poll(() => askQuietly<number>('lecture()?.readyState ?? 0')).toBeGreaterThan(1);
    await askQuietly('lecture().currentTime = 40; lecture().play(); 1');
    await expect.poll(() => askQuietly<number>('lecture().currentTime')).toBeGreaterThan(42);
    picture('5-long');
  });

  it('plays again after the app was closed, without asking', async () => {
    look('again');
    page = await open();
    await wait(2500);
    // Nothing on the home screen moves away from under a finger
    const moves = await page.evaluate(
      () =>
        new Promise<string[]>((done) => {
          const all: string[] = [];
          new PerformanceObserver((list) => {
            for (const entry of list.getEntries() as (PerformanceEntry & { value: number; sources: { node: Element | null }[] })[])
              all.push(`${Math.round(entry.startTime)} ms: ${entry.value.toFixed(3)} ${entry.sources.map(({ node }) => node?.className).join(', ')}`);
          }).observe({ type: 'layout-shift', buffered: true });
          setTimeout(() => done(all), 300);
        })
    );
    console.log('moves:', moves);
    await openCourse();
    await touch(page.getByTestId('play-button'));
    await expect.poll(async () => (await videoNow(page)).playing).toBe(true);
  });

  it('fills the whole screen on its side, and Back leaves it', async () => {
    look('fullscreen');
    await stayInCourse();
    const size = () =>
      page.evaluate(() => ({ width: Math.round(innerWidth * devicePixelRatio), height: Math.round(innerHeight * devicePixelRatio) }));
    const [width, height] = shell('wm size')
      .match(/(\d+)x(\d+)\s*$/)!
      .slice(1)
      .map(Number);
    const upright = await size();
    expect(Math.abs(upright.width - width)).toBeLessThan(3);
    await showButtons();
    await touch(page.getByTestId('fullscreen-button'));
    await expect.poll(async () => (await size()).width).toBeGreaterThan(height - 3);
    expect((await size()).height).toBeGreaterThan(width - 3);
    await wait(1000);
    picture('6-fullscreen');

    // Real fingers on the glass
    const before = volumeNow();
    shell(`input swipe ${Math.round(height * 0.85)} ${Math.round(width * 0.7)} ${Math.round(height * 0.85)} ${Math.round(width * 0.35)} 400`);
    await wait(500);
    expect(volumeNow()).toBeGreaterThan(before);
    shell(`input swipe ${Math.round(height * 0.12)} ${Math.round(width * 0.7)} ${Math.round(height * 0.12)} ${Math.round(width * 0.35)} 400`);
    await wait(250);
    picture('7-brightness');
    expect(shell('dumpsys window windows')).toMatch(/sbrt=(0?\.[5-9]|1)/);

    shell('input keyevent KEYCODE_BACK');
    await expect.poll(size).toEqual(upright);
    expect(linesOf('dumpsys activity activities', /mResumedActivity|topResumedActivity/)[0]).toContain(APP);
  });

  it('goes to fullscreen when the phone is turned', async () => {
    look('turn');
    await stayInCourse();
    const isFull = () => page.evaluate(() => document.querySelector('.player-frame.is-full') !== null);
    shell('settings put system accelerometer_rotation 0; settings put system user_rotation 1');
    await expect.poll(isFull).toBe(true);
    await wait(700);
    picture('8-turned');
    shell('settings put system user_rotation 0');
    await expect.poll(isFull).toBe(false);
    shell('settings put system accelerometer_rotation 1');
  });

  it('turns to its side also when the phone does not turn by itself', async () => {
    look('locked');
    shell('settings put system accelerometer_rotation 0; settings put system user_rotation 0');
    await openCourse();
    const isWide = () => page.evaluate(() => innerWidth > innerHeight);
    await touch(page.getByTestId('enter-notebook-mode-btn'));
    await expect.poll(isWide).toBe(true);
    await wait(2000);
    picture('8-notebook-locked');
    const room = await askQuietly<string>(`JSON.stringify({
      window: [innerWidth, innerHeight], view: [visualViewport.width, visualViewport.height, visualViewport.offsetTop, visualViewport.scale],
      ...Object.fromEntries(['.player-frame', '.stage', '.notebook', '.desk', '.ribbon', '.notebook-soon'].map((one) => {
        const box = document.querySelector(one)?.getBoundingClientRect();
        return [one, box && [box.left, box.top, box.width, box.height].map(Math.round).join()];
      })),
      style: document.documentElement.getAttribute('style'), room: document.querySelector('.ribbon')?.dataset.room,
    })`);
    console.log(room);
    await expect.poll(() => page.getByTestId('tool-pen').isVisible()).toBe(true);
    shell('input keyevent KEYCODE_BACK');
    await expect.poll(isWide).toBe(false);

    await showButtons();
    await touch(page.getByTestId('fullscreen-button'));
    await expect.poll(isWide).toBe(true);
    shell('input keyevent KEYCODE_BACK');
    await expect.poll(isWide).toBe(false);
    shell('settings put system accelerometer_rotation 1');
  });

  it('goes on in a small window when the student leaves', async () => {
    look('small');
    await stayInCourse();
    await play();
    shell('input keyevent KEYCODE_HOME');
    const isPinned = () => /pinned/i.test(shell('dumpsys activity activities'));
    await expect.poll(isPinned).toBe(true);
    await expect.poll(() => page.evaluate(() => document.documentElement.classList.contains('is-small'))).toBe(true);
    const before = (await videoNow(page)).time;
    await wait(3000);
    picture('9-small-window');
    expect((await videoNow(page)).time).toBeGreaterThan(before + 1.5);
    startApp();
    await expect.poll(() => page.evaluate(() => document.documentElement.classList.contains('is-small'))).toBe(false);
    await wait(2000);
    picture('10-back-from-small');
    expect(await page.evaluate(() => document.querySelector('.player-frame.is-full'))).toBeNull();
    // Nothing of the small window or of fullscreen is left
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--safe-top'))).toBe('0px');
  });

  it('stops when the screen goes off, or plays on if the student wants that', async () => {
    look('screen-off');
    await stayInCourse();
    const sleep = async (ms: number) => {
      shell('input keyevent KEYCODE_SLEEP');
      await wait(ms);
    };
    const wake = async () => {
      shell('input keyevent KEYCODE_WAKEUP; wm dismiss-keyguard');
      await wait(1500);
    };
    await play();
    await sleep(3000);
    expect((await videoNow(page)).playing).toBe(false);
    await wake();

    await showButtons();
    await touch(page.getByTestId('settings-button'));
    await touch(page.getByRole('switch', { name: 'Sound goes on with the screen off' }));
    shell('input keyevent KEYCODE_BACK');
    await play();
    await sleep(500);
    const from = { video: (await videoNow(page)).time, clock: Date.now() };
    await wait(20_000);
    const to = await videoNow(page);
    console.log('screen off', from, to, linesOf('dumpsys media_session', /state=|description=/).slice(0, 8));
    expect(to.playing).toBe(true);
    expect(shell('dumpsys notification --noredact')).toMatch(new RegExp(`NotificationRecord.*${APP}`));
    // Headphones
    shell('cmd media_session dispatch pause');
    await expect.poll(async () => (await videoNow(page)).playing).toBe(false);
    shell('cmd media_session dispatch play');
    await expect.poll(async () => (await videoNow(page)).playing).toBe(true);
    shell('cmd media_session dispatch pause');
    await wake();
    await wait(1000);
    shell('cmd statusbar expand-notifications');
    await wait(1500);
    picture('11-message');
    shell('cmd statusbar collapse');
    await wait(500);
  });

  it('takes a link that was shared in the YouTube app', async () => {
    look('youtube');
    shell(
      `am start -a android.intent.action.SEND -t text/plain --es android.intent.extra.TEXT 'Big Buck Bunny https://youtu.be/aqz-KE-bpKQ' -n ${APP}/me.shalinchaudhary.smartplayer.MainActivity`
    );
    await expect.poll(() => page.getByLabel('Links, one in each line').inputValue()).toBe('https://youtu.be/aqz-KE-bpKQ');
    await wait(900);
    picture('12-shared');
    await touch(say('Add video'));
    await wait(8000);
    picture('13-youtube');
    const frame = page.frames().find((one) => one.url().includes('youtube'));
    console.log('YouTube:', frame?.url().slice(0, 200), await frame?.evaluate(() => document.body.innerText.slice(0, 300)).catch(String));
  });

  it('saves a notebook in the downloads', async () => {
    look('notebook');
    await openCourse();
    await touch(page.getByTestId('enter-notebook-mode-btn'));
    await page.getByTestId('notebook').waitFor();
    await touch(page.getByTestId('tool-pen'));
    const box = (await page.locator('[data-testid="page-1"] .sheet').boundingBox())!;
    const ratio = await page.evaluate(() => devicePixelRatio);
    const top = Number(/statusBars.*?frame=\[0,0\]\[\d+,(\d+)\]/.exec(shell('dumpsys window'))?.[1] ?? 0);
    const at = (x: number, y: number) => `${Math.round((box.x + x) * ratio)} ${Math.round((box.y + y) * ratio + top)}`;
    shell(`input swipe ${at(40, 80)} ${at(260, 160)} 500`);
    await wait(500);
    picture('14-notebook');
    await touch(say('Save and PDF'));
    await page.getByText(/Saved in your downloads/).waitFor();
    picture('15-saved');
    const folder = '/sdcard/Download/Smart Video Player Pro';
    console.log(shell(`ls -la "${folder}"`));
    expect(shell(`head -c 5 "${folder}"/*.pdf`)).toBe('%PDF-');
  });

  it('opens a folder that the student chooses himself, and remembers it', async () => {
    look('folder');
    page = await open();
    await touch(page.getByRole('button', { name: /add playlist/i }).first());
    await touch(say('Another folder'));
    await wait(2500);
    picture('16-folder-window');
    await tapOn(/^Movies\|/, /^SSC Maths\|/);
    await tapOn(/^SSC Maths\|/, /^Ch 1\|/);
    picture('17-folder-chosen');
    await tapOn(/^use this folder/i);
    await tapOn(/^allow\|/i);
    await loaded(page);
    await wait(500);
    picture('18-folder-open');
    await openCourse();
  });

  it('plays a video that is opened in a file manager', async () => {
    look('opened');
    const known = shell('content query --uri content://media/external/video/media --projection _id:_display_name');
    const id = /_id=(\d+), _display_name=Sir writes\.mp4/.exec(known)![1];
    shell(
      `am start -a android.intent.action.VIEW -t video/mp4 -d content://media/external/video/media/${id} --grant-read-uri-permission -n ${APP}/me.shalinchaudhary.smartplayer.MainActivity`
    );
    await expect.poll(() => page.locator('.lecture.is-active').textContent()).toContain('Sir writes');
    await expect.poll(async () => (await videoNow(page)).playing).toBe(true);
    await wait(700);
    picture('20-opened');
  });

  it('reminds the student in the evening, and knows his last courses', async () => {
    look('reminder');
    await page.evaluate(() => window.lecture()?.pause());
    await page.evaluate(() => (window.location.hash = '#home'));
    await touch(page.getByTitle('Profile, photo and PIN'));
    await touch(page.getByRole('tab', { name: 'Home & theme' }));
    await touch(page.getByRole('switch', { name: /Remind me every day/ }));
    if (android >= 33) await tapOn(/^Allow\|/i);
    await page.getByLabel('Time of the reminder').waitFor();
    await wait(400);
    picture('21-reminder');
    shell('input keyevent KEYCODE_BACK');
    shell('input keyevent KEYCODE_HOME');
    await wait(2000);
    const alarms = linesOf('dumpsys alarm', new RegExp(`${APP}|ring`));
    console.log(alarms.slice(0, 8), linesOf('dumpsys shortcut', /shortLabel=(SSC|Long|Opened)/));
    expect(alarms.join()).toMatch(/\*walarm\*:ring|tag=.*ring/);
    shell(`am broadcast -a ring -n ${APP}/me.shalinchaudhary.smartplayer.Reminder`);
    await wait(1500);
    shell('cmd statusbar expand-notifications');
    await wait(1200);
    picture('22-reminder-message');
    expect(shell('dumpsys notification --noredact')).toMatch(/Time to study|Keep your streak/);
    shell('cmd statusbar collapse');
    startApp();
    await wait(1000);
    expect(linesOf('dumpsys notification --noredact', new RegExp(`NotificationRecord.*pkg=${APP} .* id=2 `))).toEqual([]);
  });

  it('Smart Adaptive reads ahead', async () => {
    look('adaptive');
    await openCourse();
    await touch(page.locator('.lectures').getByText('Teacher', { exact: true }));
    await loaded(page);
    await page.evaluate(() => window.lecture()!.pause());
    await showButtons();
    await touch(page.getByTestId('settings-button'));
    await touch(page.getByTestId('smart-adaptive-toggle'));
    await expect.poll(() => page.getByTestId('smart-adaptive-status').textContent()).toMatch(/^(Tuned to|The teacher|Nobody talks|Once more)/);
    picture('23-adaptive');
    shell('input keyevent KEYCODE_BACK');
  });

  it('loses nothing when Android closes it, or deletes its databases on a full phone', async () => {
    look('safe');
    await openCourse();
    await touch(page.getByTestId('enter-notebook-mode-btn'));
    await page.getByTestId('notebook').waitFor();
    await wait(1500);
    await touch(page.locator('[data-testid="page-1"] .sheet'), { x: 200, y: 100 });
    await wait(1500);
    shell('input text "Ratio%sof%sages"');
    await wait(700);
    picture('24-typing');
    shell('input keyevent KEYCODE_HOME');
    const kept = (name: string) => quiet(`cat /data/data/${APP}/files/${name}.json`);
    await expect.poll(() => kept('drafts')).toContain('Ratio of ages');
    await expect.poll(() => kept('library')).toContain('SSC Maths');

    shell(`am force-stop ${APP}`);
    console.log(shell(`ls -d /data/data/${APP}/app_webview/*/IndexedDB/*; rm -rf /data/data/${APP}/app_webview/*/IndexedDB`));
    await openCourse();
    await touch(page.getByTestId('enter-notebook-mode-btn'));
    await page.getByTestId('notebook').waitFor();
    await wait(1500);
    picture('25-after-loss');
    // One page that is not saved
    expect(await page.getByTestId('tool-export').locator('.tool-badge').textContent()).toBe('1');
    shell('input keyevent KEYCODE_HOME');
    await wait(2000);
    expect(kept('drafts')).toContain('Ratio of ages');
    startApp();
  });

  it('comes back after Android has taken its memory away', async () => {
    look('killed');
    shell(`kill -9 ${pageProcess()}`);
    await wait(4000);
    await endDevice();
    page = await pageOfApp();
    await page.locator('#root > *').first().waitFor();
    picture('19-after-kill');
  });

  it('fits on a tablet, also on its side', async () => {
    look('tablet');
    shell('wm size 1200x1920; wm density 240; settings put system accelerometer_rotation 0; settings put system user_rotation 0');
    await wait(3000);
    const fits = async (name: string) => {
      await wait(1200);
      picture(name);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    };
    page = await open();
    await fits('26-tablet');
    await openCourse();
    await fits('27-tablet-player');
    shell('settings put system user_rotation 1');
    await wait(1500);
    await fits('28-tablet-wide');
    expect(await page.evaluate(() => document.querySelector('.player-frame.is-full'))).toBeNull();
    shell(`${size}; settings put system user_rotation 0; settings put system accelerometer_rotation 1`);
    await wait(2000);
  });

  it.runIf(existsSync(`${process.cwd()}/${REAL}`))('the real app can be installed, and plays a course', async () => {
    look('real');
    const real = APP.replace(/\.test$/, '');
    shell(`am force-stop ${APP}`);
    console.log(adb('install', '-r', `${process.cwd()}/${REAL}`));
    shell(`am start -W -n ${real}/.MainActivity`);
    await tapOn(/^Add playlist\|/);
    await tapOn(/^Show my videos\|/);
    await tapOn(/^Allow( all)?\|/i);
    await wait(1500);
    picture('29-real');
    await tapOn(/^SSC Maths/);
    await wait(2500);
    await tapOn(/^Play\|/);
    await wait(2000);
    picture('30-real-plays');
    expect(linesOf('dumpsys media_session', new RegExp(`${real}/|state=PlaybackState`)).join()).toMatch(/PLAYING|state=3/);
    // Nobody can look into it
    expect(shell('cat /proc/net/unix')).not.toContain(`webview_devtools_remote_${shell(`pidof ${real}`).trim()}`);
  });

  it('has not crashed in all this time', () => {
    expect(diary(/Process: me\.shalin|>>> (me\.shalin|.*sandboxed)|ANR in me\.shalin/)).toBe('');
  });
});
