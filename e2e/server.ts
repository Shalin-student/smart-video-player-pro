import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { TestProject } from 'vitest/node';

declare module 'vitest' {
  export interface ProvidedContext {
    url: string;
    lectures: string;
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
  '.webmanifest': 'application/manifest+json',
  '.mp4': 'video/mp4',
};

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
        ? join(built, path.slice(BASE.length) || 'index.html')
        : null;
    try {
      if (!file) throw new Error('outside');
      const body = await readFile(file);
      response.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'access-control-allow-origin': '*' });
      response.end(body);
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const origin = `http://localhost:${(server.address() as AddressInfo).port}`;
  project.provide('url', process.env.APP_URL ?? origin + BASE);
  project.provide('lectures', `${origin}/lectures/`);
  return () => void server.close();
}
