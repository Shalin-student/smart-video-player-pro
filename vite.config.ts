import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { earlyApp, site } from './site/plugin';

/** The film, pages and pictures for search engines and new visitors, and news for the Android app. The app works without them, so nobody has to save them. */
const isForVisitors = (file: string) =>
  /^(film|pictures|licenses)\/|\.(xml|txt)$|^android\.json$/.test(file) || (file.endsWith('.html') && file !== 'index.html');

const filesIn = (folder: string) =>
  readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(folder, join(entry.parentPath, entry.name)).split(sep).join('/'));

/** The Android app gets only what it needs: no film, no pages for visitors and nothing for the browser around the page. */
function phoneFiles(): Plugin {
  let publicDir = '';
  return {
    name: 'phone-files',
    configResolved(config) {
      publicDir = config.publicDir;
    },
    generateBundle() {
      for (const file of filesIn(publicDir))
        if (!/^(film|pictures)\/|\.(html|webmanifest)$|^(apple-touch|icon-maskable|android\.json)/.test(file))
          this.emitFile({ type: 'asset', fileName: file, source: readFileSync(join(publicDir, file)) });
    },
    transformIndexHtml: { order: 'pre', handler: (html) => html.replace(/^.*(<!--|rel="(manifest|apple-touch-icon)"|name="apple-).*\n/gm, '') },
  };
}

/** Writes sw.js with the list of all files of this version, so that the whole app works without internet. */
function serviceWorker(): Plugin {
  let publicDir = '';
  return {
    name: 'service-worker',
    apply: 'build',
    enforce: 'post',
    configResolved(config) {
      publicDir = config.publicDir;
    },
    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        const extra = filesIn(publicDir);
        const files = [...new Set([...Object.keys(bundle), 'index.html', ...extra])]
          .filter((file) => !file.endsWith('.map') && !isForVisitors(file))
          .sort();
        const hash = createHash('sha256');
        for (const file of files) {
          const part = bundle[file];
          hash
            .update(file)
            .update(part ? (part.type === 'chunk' ? part.code : part.source) : extra.includes(file) ? readFileSync(join(publicDir, file)) : '');
        }
        const source = readFileSync(new URL('src/serviceWorker.js', import.meta.url), 'utf8')
          .replace('__VERSION__', hash.digest('hex').slice(0, 12))
          .replace("'__FILES__'", files.map((file) => JSON.stringify(`./${file}`)).join(', '));
        this.emitFile({ type: 'asset', fileName: 'sw.js', source });
      },
    },
  };
}

export default defineConfig(({ mode }) => {
  // `npm run build:android` makes the files that lie inside of the Android app (see android/)
  const isAndroid = mode === 'android';
  return {
    base: process.env.VITE_BASE_PATH || '/',
    plugins: isAndroid ? [react(), earlyApp(), phoneFiles()] : [react(), site(), earlyApp(), serviceWorker()],
    build: {
      copyPublicDir: !isAndroid,
      // Small fonts stay files of their own: inside of the styles, everybody would load them. The public pages need the portrait as a file
      assetsInlineLimit: (file) => (/\.woff2$|\/shalin-small\.webp$/.test(file.replaceAll('\\', '/')) ? false : undefined),
    },
    // Used only inside a worker, where Vite would find it late and reload the page while developing
    optimizeDeps: { include: ['mediabunny'] },
    server: {
      port: 5199,
      strictPort: true,
    },
  };
});
