import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type BrowserContext, type BrowserContextOptions, type Page } from 'playwright-core';
import { expect, inject, onTestFailed } from 'vitest';
import type { PlayerAppState, VideoItem } from '../src/types/player';
import { CHROME } from './chrome';
import { replaceYouTube, type YouTubeLists } from './youtube';

declare global {
  interface Window {
    /** The <video> of the open lecture. The app keeps it in a closed box, so the tests take note when it is made. */
    lecture: () => HTMLVideoElement | null;
  }
}

export const FILES = ['01 Ratio.mp4', '02 Percent.mp4', '03 Teacher.mp4'];

export interface App {
  page: Page;
  context: BrowserContext;
  /** Errors that the page wrote to its console. */
  errors: string[];
  close: () => Promise<void>;
}

interface AppOptions extends Pick<BrowserContextOptions, 'viewport' | 'hasTouch' | 'isMobile' | 'deviceScaleFactor' | 'colorScheme'> {
  /** Lectures of the folder that the app is given. They may be in folders themselves: `Ch 1/01 Ratio.mp4`. */
  files?: string[];
  /** Somebody who has never opened the app sees the front page first. */
  isNew?: boolean;
  /** What the app has stored already. */
  library?: PlayerAppState;
  /** Runs in the page before the app. */
  before?: () => void;
  /** Playlists that YouTube has. */
  youTube?: YouTubeLists;
  /** Where friends find each other with a code, in place of the public helpers. */
  helper?: string;
}

/** Runs in the page before the app. */
export function rememberVideos(): void {
  const videos: HTMLVideoElement[] = [];
  const create = document.createElement;
  document.createElement = ((...args: Parameters<Document['createElement']>) => {
    const made = create.apply(document, args);
    if (made instanceof HTMLVideoElement) videos.push(made);
    return made;
  }) as Document['createElement'];
  Object.assign(window, { lecture: () => videos.filter((el) => el.isConnected && el.getRootNode() !== document).pop() ?? null });
}

/**
 * Opens the app in a real Chrome with an empty profile.
 * Only the folder window of the system is replaced: it gives back a real folder of the browser's private file system.
 */
export async function openApp({
  files = FILES,
  library,
  isNew = false,
  before,
  youTube,
  helper,
  viewport = { width: 1440, height: 900 },
  ...device
}: AppOptions = {}): Promise<App> {
  const profile = mkdtempSync(join(tmpdir(), 'svpp-'));
  const context = await chromium.launchPersistentContext(profile, {
    ...CHROME,
    viewport,
    ...device,
    acceptDownloads: true,
  });
  await replaceYouTube(context, youTube);
  const page = context.pages()[0] ?? (await context.newPage());
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error' && !/ERR_|Failed to load resource/.test(message.text())) errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  await context.addInitScript(rememberVideos);
  await context.addInitScript(() => {
    Object.assign(window, {
      showDirectoryPicker: async () => (await navigator.storage.getDirectory()).getDirectoryHandle('SSC Maths'),
    });
  });
  if (!isNew) await page.addInitScript(() => localStorage.setItem('svpp-opened', '1'));
  if (before) await page.addInitScript(before);
  if (helper) await page.addInitScript((url) => localStorage.setItem('svpp-together-helpers', JSON.stringify([url])), helper);
  if (library) {
    await page.addInitScript((state) => {
      if (!localStorage.getItem('smart-video-player-pro:v2')) localStorage.setItem('smart-video-player-pro:v2', state);
    }, JSON.stringify(library));
  }
  await page.goto(inject('url'), { waitUntil: 'load' });
  // A new Chrome on Windows has a tab of its own in front, and only the tab in front may use fullscreen
  await page.bringToFront();
  await page.evaluate(
    async ({ names, from }) => {
      const course = await (await navigator.storage.getDirectory()).getDirectoryHandle('SSC Maths', { create: true });
      for (const path of names) {
        const folders = path.split('/');
        const name = folders.pop()!;
        let folder = course;
        for (const inner of folders) folder = await folder.getDirectoryHandle(inner, { create: true });
        const data = await (await fetch(from + encodeURIComponent(name))).blob();
        const out = await (await folder.getFileHandle(name, { create: true })).createWritable();
        await out.write(data);
        await out.close();
      }
    },
    { names: files, from: inject('lectures') }
  );
  // Tests on other computers cannot be watched, so a failed one tells what was on the screen at its end
  let screen = 'nothing';
  onTestFailed(() => console.log(`On the screen of the failed test: ${screen}`));
  return {
    page,
    context,
    errors,
    close: async () => {
      screen = await page
        .evaluate(() =>
          JSON.stringify({
            address: location.hash,
            state: `${document.documentElement.className}, ${document.visibilityState}, ${document.hasFocus() ? 'in front' : 'not in front'}`,
            fullscreen: document.fullscreenElement !== null,
            text: document.body.innerText.replace(/\s+/g, ' ').slice(0, 500),
          })
        )
        .catch((error: Error) => error.message);
      await context.close();
      rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    },
  };
}

export const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/** Adds the folder through the app's own buttons and waits until the first lecture is loaded. */
export async function addFolder(page: Page): Promise<void> {
  await page
    .getByRole('button', { name: /add playlist/i })
    .first()
    .click();
  await page.getByRole('button', { name: /pick folder/i }).click();
  await loaded(page);
}

export async function loaded(page: Page): Promise<void> {
  await page.waitForFunction(() => (window.lecture()?.readyState ?? 0) >= 2);
}

export interface VideoNow {
  time: number;
  rate: number;
  playing: boolean;
  title: string;
}

export function videoNow(page: Page): Promise<VideoNow> {
  return page.evaluate(() => {
    const el = window.lecture();
    return {
      time: el?.currentTime ?? -1,
      rate: el?.playbackRate ?? 0,
      playing: Boolean(el && !el.paused && !el.ended),
      // The Android app has no such words for the system. It tells them itself
      title: navigator.mediaSession?.metadata?.title ?? '',
    };
  });
}

/** Writes down the speed 50 times per second while the video plays. Returns a function that gives the list. */
export async function recordSpeed(page: Page): Promise<() => Promise<{ time: number; rate: number }[]>> {
  await page.evaluate(() => {
    const list: { time: number; rate: number }[] = [];
    Object.assign(window, { __speeds: list });
    setInterval(() => {
      const el = window.lecture();
      if (el && !el.paused) list.push({ time: el.currentTime, rate: el.playbackRate });
    }, 20);
  });
  return () => page.evaluate(() => (window as unknown as { __speeds: { time: number; rate: number }[] }).__speeds.splice(0));
}

/** How many seconds of video go by in one second: not what the player says, but what the student hears. */
export function realSpeed(page: Page, ms = 1500): Promise<number> {
  return page.evaluate(async (time) => {
    const el = window.lecture()!;
    const from = { video: el.currentTime, clock: performance.now() };
    await new Promise((done) => setTimeout(done, time));
    return ((el.currentTime - from.video) * 1000) / (performance.now() - from.clock);
  }, ms);
}

/** Is the player as large as the screen? It must use the fullscreen of the system wherever there is one, and else fill the window. */
export async function isFullscreen(page: Page): Promise<boolean> {
  const { fills, system } = await page.evaluate(() => ({
    fills: document.querySelector('.player-frame.is-full') !== null,
    system: document.fullscreenElement !== null,
  }));
  if (system !== (fills && inject('fullscreen'))) throw new Error(`Player fills the screen: ${fills}. Fullscreen of the system: ${system}.`);
  return fills;
}

/** Like the Esc key, which the browser handles itself. */
export async function leaveFullscreen(page: Page): Promise<void> {
  if (!(await isFullscreen(page))) throw new Error('The player is not in fullscreen.');
  if (inject('fullscreen')) await page.evaluate(() => document.exitFullscreen());
  else await page.keyboard.press('f');
}

/** Goes to fullscreen, plays a bit and pauses: the drawing tools come by themselves. */
export async function openStudio(page: Page): Promise<void> {
  await page.keyboard.press('f');
  await wait(400);
  await page.keyboard.press(' ');
  await wait(700);
  await page.keyboard.press('k');
  await page.getByRole('toolbar', { name: 'Drawing tools' }).first().waitFor();
}

export async function openNotebook(page: Page): Promise<void> {
  await page.locator('.stage').hover();
  await page.getByTestId('enter-notebook-mode-btn').click();
  await page.getByTestId('notebook').waitFor();
  await wait(300);
}

/** The place of the picture itself on the screen, without the black bars next to it. */
export function pictureBox(page: Page): Promise<{ x: number; y: number; width: number; height: number }> {
  return page.evaluate(() => {
    const el = window.lecture()!;
    const box = el.getBoundingClientRect();
    const scale = Math.min(box.width / el.videoWidth, box.height / el.videoHeight);
    const [width, height] = [el.videoWidth * scale, el.videoHeight * scale];
    return { x: box.x + (box.width - width) / 2, y: box.y + (box.height - height) / 2, width, height };
  });
}

export type Point = [number, number];

/** A point of a page or picture, in its own units (page: 1480 × 920, picture: 1920 × 1080). */
export async function pointOn(page: Page, sheet: string, width: number): Promise<(x: number, y: number) => Point> {
  const box = (await page.locator(sheet).first().boundingBox())!;
  return (x, y) => [box.x + (x * box.width) / width, box.y + (y * box.width) / width];
}

export async function drag(page: Page, points: Point[]): Promise<void> {
  await page.mouse.move(...points[0]);
  await page.mouse.down();
  for (const point of points.slice(1)) await page.mouse.move(...point, { steps: 6 });
  await page.mouse.up();
}

/** The library as the browser has stored it, or null before the first save. */
export function savedLibrary(page: Page): Promise<PlayerAppState | null> {
  return page.evaluate(
    () =>
      new Promise<PlayerAppState | null>((resolve, reject) => {
        const open = indexedDB.open('smart-video-player-pro-state');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const get = open.result.transaction('snapshots').objectStore('snapshots').get('app-state-v2');
          get.onerror = () => reject(get.error);
          get.onsuccess = () => {
            open.result.close();
            resolve(get.result ?? null);
          };
        };
      })
  );
}

export async function savedVideos(page: Page): Promise<VideoItem[]> {
  return (await savedLibrary(page))?.playlists.flatMap((playlist) => playlist.videos) ?? [];
}

/** How many pixels are drawn inside a box of the screen. */
export function inkIn(page: Page, sheet: string, from: Point, to: Point): Promise<number> {
  return page.evaluate(
    ({ selector, x1, y1, x2, y2 }) => {
      let count = 0;
      for (const canvas of document.querySelector(selector)!.querySelectorAll('canvas')) {
        if (canvas.width === 0) continue;
        const box = canvas.getBoundingClientRect();
        const k = canvas.width / box.width;
        const { data } = canvas
          .getContext('2d')!
          .getImageData(
            Math.round((x1 - box.left) * k),
            Math.round((y1 - box.top) * k),
            Math.max(1, Math.round((x2 - x1) * k)),
            Math.max(1, Math.round((y2 - y1) * k))
          );
        for (let i = 3; i < data.length; i += 4) if (data[i] > 40) count += 1;
      }
      return count;
    },
    { selector: sheet, x1: from[0], y1: from[1], x2: to[0], y2: to[1] }
  );
}

export async function openSpeedMenu(page: Page): Promise<void> {
  if ((await page.getByRole('dialog', { name: 'Speed and settings' }).count()) > 0) return;
  await page.locator('.stage').hover();
  await page.getByTestId('speed-button').click();
}

export async function pickSpeed(page: Page, rate: number): Promise<void> {
  await openSpeedMenu(page);
  await page.getByTestId(`speed-opt-${rate}`).click();
}

export async function openLecture(page: Page, title: string): Promise<void> {
  await page.locator('.lectures').getByText(title, { exact: true }).click();
}

/** Looks at many windows: everything in these bars has a place of its own. */
export async function expectRoomFor(page: Page, bars: string, look: () => Promise<unknown> = async () => {}): Promise<void> {
  const crowded = () =>
    page.evaluate((selector) => {
      const all = [...document.querySelectorAll(selector)]
        .flatMap((bar) => [...bar.querySelectorAll('button, select, input, .time')])
        .map((el) => ({ el, name: el.getAttribute('aria-label') ?? el.textContent, box: el.getBoundingClientRect() }))
        .filter(({ box }) => box.width > 0);
      const overlap = (a: DOMRect, b: DOMRect) =>
        Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
      const laps = all.flatMap((a, i) => all.slice(i + 1).flatMap((b) => (overlap(a.box, b.box) ? `${a.name} lies on ${b.name}` : [])));
      const frame = (el: Element) => el.closest(selector)!.getBoundingClientRect();
      const outside = all.flatMap(({ el, name, box }) =>
        box.left < frame(el).left - 1 || box.right > frame(el).right + 1 ? `${name} sticks out` : []
      );
      return all.length > 5 ? [...laps, ...outside] : ['nothing is there'];
    }, bars);
  for (const width of [1920, 1536, 1440, 1366, 1280, 1250, 1100, 1024, 900, 820, 768, 700]) {
    await page.setViewportSize({ width, height: 760 });
    await wait(120);
    await look();
    await expect.poll(crowded, { message: `${width} wide` }).toEqual([]);
  }
}
