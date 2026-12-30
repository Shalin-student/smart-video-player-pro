import { readFileSync } from 'node:fs';
import { transformWithEsbuild, type Plugin, type Rollup } from 'vite';
import { GUIDES } from './guides';
import { type Files, frontHead, frontPage, guidePage, llms, notFoundPage, robots, sitemap } from './page';

const FONTS = '/src/styles/fonts/';
const PORTRAIT = '/src/assets/maker/shalin-small.webp';
const read = (file: string) => readFileSync(new URL(file, import.meta.url), 'utf8').replaceAll('./fonts/', FONTS);
const small = async (...files: string[]) =>
  (await transformWithEsbuild(files.map(read).join('\n'), 'site.css', { loader: 'css', minify: true })).code;
const forFront = () => small('./shared.css', './landing.css', '../src/styles/maker.css');
const forGuides = () => small('./shared.css', './article.css');

/** Everything that a page needs, with the address of every file of ours. */
const filesFor = async (addressOf: (source: string) => string): Promise<Files> => ({
  css: (await forGuides()).replace(/\/src\/styles\/fonts\/[\w-]+\.woff2/g, addressOf),
  fonts: [`${FONTS}bricolage-800.woff2`, `${FONTS}jakarta.woff2`].map(addressOf),
  portrait: addressOf(PORTRAIT),
});

/**
 * The public pages. The front page is written into index.html, so that it can be read before any script runs: by people with a slow
 * phone, and by search engines. Who has opened the app before never sees it. The other pages are files of their own.
 */
export function site(): Plugin {
  let base = '/';
  return {
    name: 'site',
    configResolved(config) {
      base = config.base;
    },
    transformIndexHtml: {
      order: 'pre',
      async handler(html) {
        const style = await forFront();
        return html.replace('<!--head-->', () => `${frontHead()}\n    <style>${style}</style>`).replace('<!--welcome-->', () => frontPage(base));
      },
    },
    configureServer(server) {
      server.watcher.on('change', (file) => /[\\/](site[\\/]\w+|maker)\.css$/.test(file) && server.ws.send({ type: 'full-reload' }));
      server.middlewares.use((request, response, next) => {
        const { pathname } = new URL(request.url ?? '/', 'http://localhost');
        const page = GUIDES.find(({ path }) => pathname === base + path || pathname === base + path.slice(0, -1));
        if (!page && pathname !== `${base}404.html`) return next();
        filesFor((source) => base + source.slice(1))
          .then((files) => {
            response.setHeader('Content-Type', 'text/html; charset=utf-8');
            response.end(page ? guidePage(page, base, files) : notFoundPage(base, files));
          })
          .catch(next);
      });
    },
    async generateBundle(_, bundle) {
      const assets = Object.values(bundle).filter((file): file is Rollup.OutputAsset => file.type === 'asset');
      const files = await filesFor((source) => {
        const asset = assets.find((file) => file.originalFileNames.some((name) => source.endsWith(name)));
        if (!asset) throw new Error(`The public pages need ${source}, but it is not in the build.`);
        return base + asset.fileName;
      });
      const emit = (fileName: string, source: string) => this.emitFile({ type: 'asset', fileName, source });
      for (const page of GUIDES) emit(`${page.path}index.html`, guidePage(page, base, files));
      emit('404.html', notFoundPage(base, files));
      emit('sitemap.xml', sitemap());
      emit('robots.txt', robots());
      emit('llms.txt', llms());
    },
  };
}

/** The app itself is loaded by a script. For somebody who comes back, its files are asked for at the same time as that script. */
export function earlyApp(): Plugin {
  let base = '/';
  return {
    name: 'early-app',
    configResolved(config) {
      base = config.base;
    },
    transformIndexHtml: {
      order: 'post',
      handler(html, { bundle }) {
        const files: string[] = [];
        for (const chunk of Object.values(bundle ?? {})) {
          if (chunk.type !== 'chunk' || !chunk.moduleIds.some((id) => id.endsWith('/src/main.tsx'))) continue;
          files.push(chunk.fileName, ...chunk.imports, ...(chunk.viteMetadata?.importedCss ?? []));
        }
        return html.replace("'__APP__'", () => files.map((file) => JSON.stringify(base + file)).join(','));
      },
    },
  };
}
