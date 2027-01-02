import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { type BrowserContext, chromium, type Page, type Route } from 'playwright-core';
import { rememberVideos, wait } from './app';
import { CHROME } from './chrome';
import { replaceYouTube, type YouTubeLists } from './youtube';

const here = fileURLToPath(new URL('.', import.meta.url));
const root = join(here, '..');
const built = join(root, 'node_modules/.cache/phone-tests');
const HOME = 'https://app.shalinchaudhary.me';

/** The files that lie inside of the Android app. */
export function buildForPhone(): void {
  const vite = join(root, 'node_modules/vite/bin/vite.js');
  execFileSync(process.execPath, [vite, 'build', '--mode', 'android', '--outDir', built, '--emptyOutDir', '--logLevel', 'warn'], {
    cwd: root,
    env: { ...process.env, NODE_ENV: 'production' },
    stdio: 'inherit',
  });
}

const TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
};

interface Video {
  uri: string;
  /** Its place on the phone, for example `Movies/SSC Maths/01 Ratio.mp4` */
  path: string;
  data: Buffer;
  seconds: number;
}

interface Message {
  what: string;
  id?: number;
  [detail: string]: unknown;
}

/**
 * A phone that is only pretended: it answers the same messages as the Android part of the app (Bridge.kt and MainActivity.kt),
 * and hands out the same files (Page.kt). The real one is tested in phone.android.ts.
 */
export class Phone {
  page!: Page;
  /** Everything that the app has said, in its order. */
  heard: Message[] = [];
  /** What the student allows when Android asks him. */
  allows: 'all' | 'some' | 'none' = 'all';
  access: 'all' | 'some' | 'none' = 'none';
  allowsMessages = true;
  /** A link that another app has sent before this one was open. */
  shared: string | null = null;
  /** What the website says about the newest version of the app. Null: it cannot be reached. */
  newest: { code: number; version: string; address: string } | null = null;
  readonly saved: { name: string; type: string; data: Buffer; isShared: boolean }[] = [];
  readonly errors: string[] = [];
  levels = { brightness: 0.5, volume: 0.4 };
  /** The second copy of the library, and the notebooks that are not saved yet (Safe.kt). */
  readonly safe: Record<string, string | undefined> = {};
  private keeping = { name: '', text: '' };
  private readonly videos: Video[];

  constructor(
    videos: Record<string, string>,
    private readonly context: BrowserContext,
    private readonly profile: string
  ) {
    this.videos = Object.entries(videos).map(([path, lecture], i) => ({
      uri: `content://media/external/video/media/${i + 1}`,
      path,
      data: readFileSync(join(here, 'lectures', lecture)),
      seconds: 60,
    }));
  }

  /** Tells the page something that it did not ask for. */
  send(event: string, data: unknown = null): Promise<void> {
    return this.page.evaluate((message) => window.phonePort!.onmessage!({ data: message }), JSON.stringify({ event, data }));
  }
  back = () => this.send('back');
  /** The last message of this kind. */
  last = (what: string) => this.heard.filter((message) => message.what === what).pop();
  /** What Android knows about one video. */
  entry = (path: string) => this.about(this.videos.find((video) => video.path === path)!);
  remove(path: string): void {
    this.videos.splice(
      this.videos.findIndex((video) => video.path === path),
      1
    );
  }

  private about({ uri, path, data, seconds }: Video, below = '') {
    return {
      uri,
      name: path.split('/').pop(),
      path: path.slice(below.length),
      size: data.length,
      modified: 1_700_000_000_000,
      type: 'video/mp4',
      seconds,
    };
  }
  private list(place: string) {
    if (this.access === 'none') throw new Error('The app may not see your videos yet.');
    const below = place.replace(/\*$/, '');
    return this.videos
      .filter(({ path }) => path.startsWith(below) && (below === place || !path.slice(below.length).includes('/')))
      .map((video) => this.about(video, below));
  }

  answer(message: Message): unknown {
    this.heard.push(message);
    const { uri, file } = message as { uri?: string; file?: number };
    switch (message.what) {
      case 'start':
        return { version: '1.0.0', code: 1, fromStore: false, volumeSteps: 15, shared: this.shared };
      case 'access':
        return this.access;
      case 'askForLibrary':
        return (this.access = this.allows);
      case 'mayRead':
        return this.access === 'none' ? 'prompt' : 'granted';
      case 'askToRead':
        return (this.access = this.allows) === 'none' ? 'denied' : 'granted';
      case 'library':
        return this.list('');
      case 'list':
        return this.list(uri!.replace('library:', ''));
      case 'look': {
        const video = this.videos.find((one) => one.uri === uri);
        if (!video) throw new Error('This file is not there any more.');
        return this.about(video);
      }
      case 'brightness':
      case 'volume':
        return (this.levels[message.what] = (message.value as number | undefined) ?? this.levels[message.what]);
      case 'shrink':
        return true;
      case 'askToNotify':
        return this.allowsMessages;
      case 'saveBegin':
        this.saved.push({ name: String(message.name), type: String(message.type), data: Buffer.alloc(0), isShared: Boolean(message.share) });
        return this.saved.length - 1;
      case 'savePart': {
        const saving = this.saved[file!];
        saving.data = Buffer.concat([saving.data, Buffer.from(String(message.part), 'base64')]);
        return null;
      }
      case 'keepBegin':
        this.keeping = { name: String(message.name), text: '' };
        return null;
      case 'keepPart':
        this.keeping.text += String(message.text);
        return null;
      case 'keepEnd':
        this.safe[this.keeping.name] = this.keeping.text;
        return null;
      case 'keepNothing':
        delete this.safe[String(message.name)];
        return null;
      case 'saveEnd':
        return this.saved[file!].isShared ? null : { uri: `content://media/external/downloads/${file}`, type: this.saved[file!].type };
      default:
        return null;
    }
  }

  /** What WebView gets for an address of this app. */
  async serve(route: Route): Promise<void> {
    const path = decodeURIComponent(new URL(route.request().url()).pathname);
    const [, kind, key] = path.split('/');
    if (kind === '~picture') return route.fulfill({ status: 404 });
    if (kind === '~nothing') return route.fulfill({ body: '<title>Nothing</title>', contentType: 'text/html' });
    if (kind === '~safe') return route.fulfill(this.safe[key] ? { body: this.safe[key], contentType: 'application/json' } : { status: 404 });
    if (kind !== '~file') {
      const file = path === '/' ? '/index.html' : path;
      try {
        return await route.fulfill({ body: readFileSync(join(built, file)), contentType: TYPES[extname(file)] ?? 'application/octet-stream' });
      } catch {
        return route.fulfill({ status: 404 });
      }
    }
    const video = this.videos.find(({ uri }) => uri === Buffer.from(key, 'base64url').toString());
    if (!video || this.access === 'none') return route.fulfill({ status: 404 });
    const { data } = video;
    const [, from, to] = /^bytes=(\d+)-(\d*)$/.exec(route.request().headers().range ?? '') ?? [];
    if (from === undefined) return route.fulfill({ body: data, contentType: 'video/mp4', headers: { 'accept-ranges': 'bytes' } });
    const end = Math.min(data.length - 1, to ? Number(to) : data.length - 1);
    return route.fulfill({
      status: 206,
      body: data.subarray(Number(from), end + 1),
      contentType: 'video/mp4',
      headers: { 'accept-ranges': 'bytes', 'content-range': `bytes ${from}-${end}/${data.length}` },
    });
  }

  /** Android has closed the app, and the student opens it again. */
  async restart(address = '/#home'): Promise<void> {
    await this.send('hidden');
    await wait(50);
    await this.page.close();
    this.heard = [];
    await this.open(address);
  }
  async open(address = '/#home'): Promise<void> {
    this.page = await this.context.newPage();
    this.page.on(
      'console',
      (message) => message.type() === 'error' && !/ERR_|Failed to load/.test(message.text()) && this.errors.push(message.text())
    );
    this.page.on('pageerror', (error) => this.errors.push(error.message));
    await this.page.goto(HOME + address);
  }
  /** The phone is almost full, and Android has deleted the databases of the app. */
  async loseDatabases(): Promise<void> {
    await this.page.close();
    const page = await this.context.newPage();
    await page.goto(`${HOME}/~nothing`);
    await page.evaluate(async () => {
      for (const { name } of await indexedDB.databases()) await new Promise((done) => (indexedDB.deleteDatabase(name!).onsuccess = done));
    });
    await page.close();
  }
  async close(): Promise<void> {
    await this.context.close();
    rmSync(this.profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

export async function openPhone(
  videos: Record<string, string>,
  { sideways = false, youTube, setup }: { sideways?: boolean; youTube?: YouTubeLists; setup?: (phone: Phone) => void } = {}
): Promise<Phone> {
  const profile = mkdtempSync(join(tmpdir(), 'svpp-phone-'));
  const context = await chromium.launchPersistentContext(profile, {
    ...CHROME,
    viewport: sideways ? { width: 844, height: 390 } : { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 2,
  });
  const phone = new Phone(videos, context, profile);
  setup?.(phone);
  await context.route(`${HOME}/**`, (route) => phone.serve(route));
  await context.route('https://shalinchaudhary.me/**', (route) =>
    phone.newest && route.request().url().endsWith('/android.json')
      ? route.fulfill({ json: phone.newest, headers: { 'access-control-allow-origin': '*' } })
      : route.abort()
  );
  await replaceYouTube(context, youTube);
  await context.exposeBinding('askPhone', (_, text: string) => {
    const message = JSON.parse(text) as Message;
    try {
      return JSON.stringify({ id: message.id, value: phone.answer(message) });
    } catch (error) {
      return JSON.stringify({ id: message.id, error: (error as Error).message });
    }
  });
  await context.addInitScript(rememberVideos);
  await context.addInitScript(() => {
    if (window !== window.top) return;
    const { askPhone } = window as unknown as { askPhone: (text: string) => Promise<string> };
    window.phonePort = {
      onmessage: null,
      postMessage: (text) =>
        void askPhone(text).then(
          (answer) => (JSON.parse(text) as { id?: number }).id !== undefined && window.phonePort!.onmessage?.({ data: answer })
        ),
    };
  });
  await phone.open();
  return phone;
}
