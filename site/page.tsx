import { renderToStaticMarkup } from 'react-dom/server';
import { Article, NotFound } from './Article';
import { appData, AUTHOR, CHANGED, DESCRIPTION, NAME, person, QUESTIONS, SITE, TITLE } from './facts';
import { FILM, FILM_SCRIPT, MISSIONS } from './film';
import { GUIDES, type GuidePage } from './guides';
import { Landing } from './Landing';

const text = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

interface Head {
  title: string;
  description: string;
  /** The address of the page behind the address of the app, for example `guide/`. */
  path: string;
  kind: 'website' | 'article';
  data: object;
}

/** What search engines and chats read about a page. */
function headOf({ title, description, path, kind, data }: Head): string {
  const url = SITE + path;
  const picture = `${SITE}pictures/share.jpg`;
  return [
    `<title>${text(title)}</title>`,
    `<meta name="description" content="${text(description)}" />`,
    `<link rel="canonical" href="${url}" />`,
    `<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1" />`,
    `<meta name="author" content="${AUTHOR}" />`,
    `<meta property="og:type" content="${kind}" />`,
    `<meta property="og:site_name" content="${NAME}" />`,
    `<meta property="og:locale" content="en_IN" />`,
    `<meta property="og:title" content="${text(title)}" />`,
    `<meta property="og:description" content="${text(description)}" />`,
    `<meta property="og:url" content="${url}" />`,
    `<meta property="og:image" content="${picture}" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta property="og:image:alt" content="${NAME}: the video player that studies with you" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${text(title)}" />`,
    `<meta name="twitter:description" content="${text(description)}" />`,
    `<meta name="twitter:image" content="${picture}" />`,
    `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`,
  ].join('\n    ');
}

const PICTURES = ['player.webp', 'studio.webp', 'notebook.webp', 'universe.webp', 'progress.webp', 'way.webp'];
export const frontHead = () => headOf({ title: TITLE, description: DESCRIPTION, path: '', kind: 'website', data: appData(PICTURES) });

const linksFrom = (base: string) => GUIDES.map(({ path, name }): [string, string] => [base + path, name]);

/** Vite gives the files their final names, so they are written here as if the project were the website. */
export const frontPage = (base: string) =>
  renderToStaticMarkup(
    <Landing
      base={base}
      files="/"
      badge={(id) => `/src/assets/ranks/small/${id}.webp`}
      photo="/src/assets/maker/shalin.webp"
      portrait="/src/assets/maker/shalin-small.webp"
      pages={linksFrom(base)}
    />
  );

const filmData = (path: string, name: string, description: string) => ({
  '@type': 'VideoObject',
  name,
  description,
  thumbnailUrl: `${SITE}pictures/${FILM.picture}.webp`,
  contentUrl: SITE + FILM.file,
  uploadDate: `${FILM.day}T09:00:00+05:30`,
  duration: `PT${Math.floor(FILM.seconds / 60)}M${FILM.seconds % 60}S`,
  inLanguage: 'en',
  author: person,
  transcript: MISSIONS.map(([, , words]) => words).join(' '),
  hasPart: MISSIONS.map(([at, title], i) => ({
    '@type': 'Clip',
    name: title,
    startOffset: at,
    endOffset: MISSIONS[i + 1]?.[0] ?? FILM.seconds,
    url: `${SITE}${path}?t=${at}`,
  })),
});

const articleData = ({ path, name, h1, description, questions, steps, hasFilm }: GuidePage) => ({
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Article',
      headline: h1,
      description,
      image: `${SITE}pictures/share.jpg`,
      datePublished: CHANGED,
      dateModified: CHANGED,
      mainEntityOfPage: SITE + path,
      author: person,
      about: { '@type': 'WebApplication', '@id': `${SITE}#app`, name: NAME, url: SITE },
      inLanguage: 'en',
    },
    {
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: NAME, item: SITE },
        { '@type': 'ListItem', position: 2, name, item: SITE + path },
      ],
    },
    {
      '@type': 'FAQPage',
      mainEntity: questions.map(([question, answer]) => ({
        '@type': 'Question',
        name: question,
        acceptedAnswer: { '@type': 'Answer', text: answer },
      })),
    },
    ...(hasFilm ? [filmData(path, h1, description)] : []),
    ...(steps
      ? [
          {
            '@type': 'HowTo',
            name: h1,
            step: steps.map(([step, what], i) => ({ '@type': 'HowToStep', position: i + 1, name: step, text: what })),
          },
        ]
      : []),
  ],
});

export interface Files {
  /** The styles, ready to be written into the page. */
  css: string;
  /** Addresses of the fonts for headings and text, which every page needs at once. */
  fonts: string[];
  portrait: string;
}

const document = (head: string, body: string, base: string, { css, fonts }: Files) => `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
    ${head}
    <meta name="theme-color" content="#4452ff" />
    ${fonts.map((font) => `<link rel="preload" href="${font}" as="font" type="font/woff2" crossorigin />`).join('\n    ')}
    <link rel="icon" type="image/svg+xml" href="${base}logo.svg" />
    <link rel="icon" type="image/png" sizes="192x192" href="${base}icon-192.png" />
    <link rel="apple-touch-icon" href="${base}apple-touch-icon.png" />
    <link rel="manifest" href="${base}manifest.webmanifest" />
    <style>${css}</style>
  </head>
  <body>
    ${body}
  </body>
</html>
`;

export function guidePage(page: GuidePage, base: string, files: Files): string {
  const { title, description, path } = page;
  const next = GUIDES[(GUIDES.indexOf(page) + 1) % GUIDES.length];
  return document(
    headOf({ title, description, path, kind: 'article', data: articleData(page) }),
    renderToStaticMarkup(<Article page={page} next={next} base={base} pages={linksFrom(base)} portrait={files.portrait} />) +
      (page.hasFilm ? `\n    <script>${FILM_SCRIPT}</script>` : ''),
    base,
    files
  );
}

export const notFoundPage = (base: string, files: Files) =>
  document(
    `<title>This page does not exist | ${NAME}</title>\n    <meta name="robots" content="noindex" />`,
    renderToStaticMarkup(<NotFound base={base} pages={linksFrom(base)} portrait={files.portrait} />),
    base,
    files
  );

/* ---------- Files for search engines and assistants ---------- */

const film = `
    <video:video>
      <video:thumbnail_loc>${SITE}pictures/${FILM.picture}.webp</video:thumbnail_loc>
      <video:title>${NAME}: every button in five minutes</video:title>
      <video:description>A small jet and Taara show every button of ${NAME}, in the real app.</video:description>
      <video:content_loc>${SITE}${FILM.file}</video:content_loc>
      <video:duration>${FILM.seconds}</video:duration>
      <video:publication_date>${FILM.day}</video:publication_date>
    </video:video>`;
const urlOf = (path: string, more = '') => `  <url>
    <loc>${SITE}${path}</loc>
    <lastmod>${CHANGED}</lastmod>${more}
  </url>`;
export const sitemap = () => `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1" xmlns:video="http://www.google.com/schemas/sitemap-video/1.1">
${urlOf('', PICTURES.map((name) => `\n    <image:image><image:loc>${SITE}pictures/${name}</image:loc></image:image>`).join(''))}
${GUIDES.map(({ path, hasFilm }) => urlOf(path, hasFilm ? film : '')).join('\n')}
</urlset>
`;

export const robots = () => `# Everybody is welcome, assistants as well
User-agent: *
Allow: /

Sitemap: ${SITE}sitemap.xml
`;

export const llms = () => `# ${NAME}

> ${DESCRIPTION}

A free web app for students who learn from video lectures. It plays files from the student's own disk, single YouTube videos and whole
YouTube playlists. Everything happens in the browser: there is no account, no server and no upload. It works offline and can be installed.

## Pages

- [Front page](${SITE}): what the app does, with pictures and questions
${GUIDES.map(({ path, name, description }) => `- [${name}](${SITE}${path}): ${description}`).join('\n')}
- [The app itself](${SITE}#home)

## Questions

${QUESTIONS.map(([question, answer]) => `**${question}** ${answer}`).join('\n\n')}
`;
