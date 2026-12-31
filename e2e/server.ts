import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import type { TestProject } from 'vitest/node';
import { CHROME } from './chrome';

declare module 'vitest' {
  export interface ProvidedContext {
    url: string;
    lectures: string;
    /** Can Chrome use the fullscreen of the system on this computer? */
    fullscreen: boolean;
  }
}

const here = fileURLToPath(new URL('.', import.meta.url));
const root = join(here, '..');
const built = join(root, 'node_modules/.cache/browser-tests');
/** In a folder of the website, like on GitHub Pages. */
const BASE = '/smart-video-player-pro/';

const TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.xml': 'application/xml',
  '.txt': 'text/plain',
  '.webmanifest': 'application/manifest+json',
  '.mp4': 'video/mp4',
};

/** Asks an empty page, without the app. A computer without a real screen says no. */
async function fullscreenHere(): Promise<boolean> {
  const browser = await chromium.launch(CHROME);
  const page = await browser.newPage();
  await page.setContent('<button>Go</button>');
  const answer = page.evaluate(
    () =>
      new Promise<string>((done) => {
        document.querySelector('button')!.onclick = () =>
          document.documentElement.requestFullscreen().then(
            () => done('yes'),
            (why) => done(`no, ${why}`)
          );
        setTimeout(() => done('no answer'), 8000);
      })
  );
  await page.click('button');
  console.log(`Fullscreen of the system on this computer: ${await answer}`);
  await browser.close();
  return (await answer) === 'yes';
}

/** Builds the app once and serves it, together with the test lectures. */
export default async function setup(project: TestProject) {
  if (!process.env.APP_URL) {
    execFileSync(process.execPath, [join(root, 'node_modules/vite/bin/vite.js'), 'build', '--outDir', built, '--emptyOutDir', '--logLevel', 'warn'], {
      cwd: root,
      env: { ...process.env, NODE_ENV: 'production', VITE_BASE_PATH: BASE },
      stdio: 'inherit',
    });
  }
  const server = createServer(async (request, response) => {
    const path = posix.normalize(decodeURIComponent(new URL(request.url ?? '/', 'http://localhost').pathname));
    const file = path.startsWith('/lectures/')
      ? join(here, path)
      : path.startsWith(BASE)
        ? join(built, path.slice(BASE.length), path.endsWith('/') ? 'index.html' : '')
        : null;
    try {
      if (!file) throw new Error('outside');
      const body = await readFile(file);
      const head = {
        'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
        'access-control-allow-origin': '*',
        'accept-ranges': 'bytes',
      };
      // Only a part of a film, so that it can jump
      const [, from, to] = /^bytes=(\d+)-(\d*)$/.exec(request.headers.range ?? '') ?? [];
      if (from === undefined) response.writeHead(200, head).end(body);
      else {
        const end = Math.min(body.length - 1, to ? Number(to) : body.length - 1);
        const range = `bytes ${from}-${end}/${body.length}`;
        response
          .writeHead(206, { ...head, 'content-range': range, 'content-length': end - Number(from) + 1 })
          .end(body.subarray(Number(from), end + 1));
      }
    } catch {
      // Like GitHub Pages, which shows the page 404.html
      const lost = await readFile(join(built, '404.html')).catch(() => '');
      response.writeHead(404, { 'content-type': 'text/html' }).end(lost);
    }
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const origin = `http://localhost:${(server.address() as AddressInfo).port}`;
  project.provide('url', process.env.APP_URL ?? origin + BASE);
  project.provide('lectures', `${origin}/lectures/`);
  project.provide('fullscreen', await fullscreenHere());
  return () => void server.close();
}
