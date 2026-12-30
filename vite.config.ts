import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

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
        const extra = readdirSync(publicDir, { recursive: true, withFileTypes: true })
          .filter((entry) => entry.isFile())
          .map((entry) => relative(publicDir, join(entry.parentPath, entry.name)).split(sep).join('/'));
        const files = [...new Set([...Object.keys(bundle), 'index.html', ...extra])].filter((file) => !file.endsWith('.map')).sort();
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

export default defineConfig({
  base: process.env.VITE_BASE_PATH || '/',
  plugins: [react(), serviceWorker()],
  // Used only inside a worker, where Vite would find it late and reload the page while developing
  optimizeDeps: { include: ['mediabunny'] },
  server: {
    port: 5199,
    strictPort: true,
  },
});
