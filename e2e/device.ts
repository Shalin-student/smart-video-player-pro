import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { _android, type AndroidDevice, type Locator, type Page } from 'playwright-core';
import { rememberVideos, wait } from './app';
import { Fingers } from './fingers';

const lectures = fileURLToPath(new URL('./lectures/', import.meta.url));
/** The version for tests lives next to the real app on a phone. */
export const APP = 'me.shalinchaudhary.smartplayer.test';

export const adb = (...args: string[]): string => execFileSync('adb', args, { encoding: 'utf8', maxBuffer: 1 << 28, timeout: 120_000 });
export const shell = (command: string): string => adb('shell', command);
/** The same, but it does not matter if it fails. */
export const quiet = (command: string): string => {
  try {
    return shell(command);
  } catch (error) {
    return String((error as { stdout?: string }).stdout ?? '');
  }
};

/** The lines of an answer of Android that are interesting. */
export const linesOf = (command: string, what: RegExp): string[] =>
  shell(command)
    .split('\n')
    .filter((line) => what.test(line));

/** The version of Android, for example 34. */
export const android = Number(quiet('getprop ro.build.version.sdk'));

/** Puts a lecture on the phone, and Android finds it. */
export function putLecture(lecture: string, place: string): void {
  const path = `/sdcard/${place}`;
  shell(`mkdir -p "${path.slice(0, path.lastIndexOf('/'))}"`);
  adb('push', join(lectures, lecture), path);
}

/**
 * A long lecture: many free bytes between its table of contents and its picture. Only the two ends are really written,
 * so it costs no time and no space.
 */
export function putLongLecture(lecture: string, place: string, gap: number): void {
  const file = readFileSync(join(lectures, lecture));
  const boxes = new Map<string, { at: number; size: number }>();
  for (let at = 0; at < file.length;) {
    const size = file.readUInt32BE(at);
    boxes.set(file.toString('latin1', at + 4, at + 8), { at, size });
    at += size;
  }
  const [moov, mdat] = [boxes.get('moov')!, boxes.get('mdat')!];
  const table = Buffer.from(file.subarray(moov.at, moov.at + moov.size));
  const head = Buffer.concat([file.subarray(0, Math.min(moov.at, mdat.at)), table]);
  // The space in between is a box of its own, with its size in 64 bits
  const space = Buffer.alloc(16);
  space.writeUInt32BE(1, 0);
  space.write('free', 4, 'latin1');
  space.writeBigUInt64BE(BigInt(gap), 8);
  const start = head.length + gap;
  const moved = start - mdat.at;
  for (let at = table.indexOf('stco', 0, 'latin1'); at >= 0; at = table.indexOf('stco', at + 4, 'latin1')) {
    const count = table.readUInt32BE(at + 8);
    for (let i = 0; i < count; i++) table.writeUInt32BE(table.readUInt32BE(at + 12 + i * 4) + moved, at + 12 + i * 4);
  }
  table.copy(head, head.length - table.length);
  const folder = mkdtempSync(join(tmpdir(), 'long-'));
  writeFileSync(join(folder, 'head'), Buffer.concat([head, space]));
  writeFileSync(join(folder, 'tail'), file.subarray(mdat.at, mdat.at + mdat.size));
  adb('push', join(folder, 'head'), join(folder, 'tail'), '/data/local/tmp/');
  const path = `/sdcard/${place}`;
  shell(`mkdir -p "${path.slice(0, path.lastIndexOf('/'))}"`);
  shell(`cp /data/local/tmp/head "${path}" && truncate -s ${start} "${path}" && cat /data/local/tmp/tail >> "${path}"`);
}

/** Android looks for new videos. */
export async function findVideos(): Promise<void> {
  quiet('content call --uri content://media --method scan_volume --arg external_primary');
  await wait(3000);
}

/** Everything that Android shows right now, also outside of the app. */
const onScreen = (): { text: string; x: number; y: number }[] => {
  const xml = quiet('uiautomator dump /sdcard/window.xml >/dev/null 2>&1; cat /sdcard/window.xml');
  return [...xml.matchAll(/<node [^>]*>/g)].map(([node]) => {
    const read = (name: string) => new RegExp(` ${name}="([^"]*)"`).exec(node)?.[1] ?? '';
    const [left, top, right, bottom] = (read('bounds').match(/\d+/g) ?? []).map(Number);
    return { text: `${read('text')}|${read('content-desc')}|${read('resource-id')}`, x: (left + right) / 2, y: (top + bottom) / 2 };
  });
};

/** Taps on a button of Android itself, until something else is there. A window that is still opening does not feel the first tap. */
export async function tapOn(what: RegExp, until?: RegExp): Promise<void> {
  for (let tries = 0; tries < 15; tries++) {
    const now = onScreen();
    if (until && now.some(({ text }) => until.test(text))) return;
    const found = now.find(({ text }) => what.test(text));
    if (found) {
      shell(`input tap ${found.x} ${found.y}`);
      await wait(700);
      if (!until) return;
    } else await wait(700);
  }
  throw new Error(
    `Nothing on the screen is like ${what}. There is: ${onScreen()
      .map(({ text }) => text)
      .join(', ')}`
  );
}

const NOISE = /AppsFilter|BackPreview|MediaPlayerWrapper|ImeTracker|InputMethod|PackageConfig|HeterodyneSyncer/;
/** What Android has written about this app. It is sorted out here, because `grep` itself crashes on some emulated phones. */
export const diary = (what = /chromium|smartplayer|AndroidRuntime|sandboxed_process|lowmemorykiller|F DEBUG|F libc/, lines = 60): string =>
  linesOf('logcat -d -b main,system,crash -t 6000', what)
    .filter((line) => !NOISE.test(line))
    .slice(-lines)
    .map((line) => line.slice(0, 260))
    .join('\n');

const shots = process.env.SHOTS_DIR ?? join(tmpdir(), 'android');
/** A picture of the whole phone, as its user sees it. */
export function picture(name: string): void {
  if (!existsSync(shots)) mkdirSync(shots, { recursive: true });
  writeFileSync(join(shots, `${name}.png`), execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 1 << 28 }));
}

let device: AndroidDevice | undefined;
/** The page inside of the app. The app must be open. */
export async function pageOfApp(): Promise<Page> {
  device ??= (await _android.devices())[0];
  let why: unknown = 'The app has no page.';
  for (let tries = 0; tries < 60; tries++) {
    // After a restart, the page of the old app is still known for a moment
    const pid = Number(quiet(`pidof ${APP}`).trim());
    const view = device.webViews().find((one) => one.pid() === pid);
    try {
      const page = await view?.page();
      if (page?.url().startsWith('https://app.')) {
        page.setDefaultTimeout(40_000);
        await page.evaluate(() => 1);
        return page;
      }
    } catch (error) {
      why = error;
    }
    await wait(500);
  }
  throw why;
}

const hands = new WeakMap<Page, Promise<Fingers>>();
/** One tap of a finger. First it waits until nothing lies on the button any more. */
export async function touch(what: Locator, at?: { x: number; y: number }): Promise<void> {
  await what.click({ trial: true });
  const page = what.page();
  if (!hands.has(page))
    hands.set(
      page,
      page
        .context()
        .newCDPSession(page)
        .then((cdp) => new Fingers(cdp))
    );
  const { x, y, width, height } = (await what.boundingBox())!;
  // A finger can only touch the part that is on the screen
  const bottom = Math.min(y + height, await page.evaluate(() => innerHeight));
  await (await hands.get(page)!).tap([x + (at?.x ?? width / 2), at ? y + at.y : (Math.max(y, 0) + bottom) / 2]);
}

/**
 * Asks the page without the tool that the other tests use. That one keeps a copy of everything that is loaded, and for a lecture of
 * 3 GB the page has no room for a copy.
 */
export async function askQuietly<T>(question: string): Promise<T> {
  const port = adb('forward', 'tcp:0', `localabstract:webview_devtools_remote_${shell(`pidof ${APP}`).trim()}`).trim();
  const pages = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()) as { url: string; webSocketDebuggerUrl: string }[];
  const line = new WebSocket(pages.find(({ url }) => url.startsWith('https://app.'))!.webSocketDebuggerUrl);
  try {
    await new Promise((done, fail) => {
      line.onopen = done;
      line.onerror = fail;
    });
    return await new Promise<T>((done, fail) => {
      setTimeout(() => fail(new Error('The page does not answer.')), 20_000);
      line.onmessage = ({ data }) => {
        const { result } = JSON.parse(String(data)) as { result: { result: { value: T }; exceptionDetails?: { text: string } } };
        if (result.exceptionDetails) fail(new Error(JSON.stringify(result.exceptionDetails)));
        else done(result.result.value);
      };
      line.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: question, awaitPromise: true, returnByValue: true } }));
    });
  } finally {
    line.close();
    adb('forward', '--remove', `tcp:${port}`);
  }
}

/** The volume of the phone. Android 11 asks for it in another way. */
export function volumeNow(): number {
  for (const ask of ['cmd media_session volume', 'media volume']) {
    const found = /volume is (\d+)/.exec(quiet(`${ask} --stream 3 --get 2>&1`));
    if (found) return Number(found[1]);
  }
  throw new Error('The phone does not tell its volume.');
}

/** Android shows the page in a process of its own. Other apps have such processes too, so this one is found through its app. */
export function pageProcess(): number {
  const found = /app=ProcessRecord\{\S+ (\d+):\S*sandboxed_process/.exec(shell(`dumpsys activity services ${APP}`));
  if (!found) throw new Error('The page has no process.');
  return Number(found[1]);
}

export function startApp(): string {
  return shell(`am start -W -n ${APP}/me.shalinchaudhary.smartplayer.MainActivity`);
}
export async function restartApp(): Promise<Page> {
  shell(`am force-stop ${APP}`);
  await wait(500);
  startApp();
  return pageOfApp();
}
/** Lets go of the phone, and of the page. */
export async function endDevice(): Promise<void> {
  await device?.close();
  device = undefined;
}

/** The app is open already, so the tests find its video in another way than in a browser: through the closed box around it. */
export async function watch(page: Page): Promise<void> {
  await page.addInitScript(rememberVideos);
  await page.reload();
}
