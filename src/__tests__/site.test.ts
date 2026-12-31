import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CHAPTERS } from '../../site/chapters';
import { DESCRIPTION, QUESTIONS, SITE, TITLE } from '../../site/facts';
import { FILM, MISSIONS } from '../../site/film';
import { GUIDES } from '../../site/guides';
import { frontHead, frontPage, guidePage, llms, notFoundPage, robots, sitemap } from '../../site/page';
import { PARTS, SECONDS } from '../components/maker/story';

const BASE = '/smart-video-player-pro/';
const files = { css: '', fonts: ['/a.woff2'], portrait: '/portrait.webp' };
const front = frontPage(BASE);
const pages = new Map([
  ['', `<head>${frontHead()}</head><body>${front}</body>`],
  ...GUIDES.map((page): [string, string] => [page.path, guidePage(page, BASE, files)]),
]);

const all = (html: string, pattern: RegExp) => [...html.matchAll(pattern)].map((match) => match[1]);
const visible = (html: string) =>
  html
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ');

describe('the public pages', () => {
  it('have a title and a description that fit into a list of search results', () => {
    const heads = [{ title: TITLE, description: DESCRIPTION }, ...GUIDES];
    for (const { title, description } of heads) {
      expect(title.length, title).toBeLessThanOrEqual(75);
      expect(description.length, description).toBeGreaterThanOrEqual(110);
      expect(description.length, description).toBeLessThanOrEqual(165);
    }
    expect(new Set(heads.map(({ title }) => title)).size).toBe(heads.length);
    expect(new Set(heads.map(({ description }) => description)).size).toBe(heads.length);
  });

  it.each([...pages])('%s has one main heading, its own address and data that search engines can read', (path, html) => {
    expect(all(html, /<h1[ >]([\s\S]*?)<\/h1>/g)).toHaveLength(1);
    expect(all(html, /<link rel="canonical" href="([^"]+)"/g)).toEqual([SITE + path]);
    const [data] = all(html, /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g).map((text) => JSON.parse(text));
    const graph = data['@graph'] as { '@type': string; mainEntity?: { name: string; acceptedAnswer: { text: string } }[] }[];
    // Every answer for search engines stands on the page too
    const questions = graph.find((part) => part['@type'] === 'FAQPage')!.mainEntity!;
    expect(questions.length).toBeGreaterThan(2);
    const text = visible(html);
    for (const { name, acceptedAnswer } of questions) {
      expect(text).toContain(name);
      expect(text).toContain(acceptedAnswer.text);
    }
  });

  it.each([...pages, ['404', notFoundPage(BASE, files)] as const])('%s has only links that lead somewhere', (path, html) => {
    const ids = (page: string) => new Set(all(page, / id="([^"]+)"/g));
    for (const link of all(html, /<a [^>]*?href="([^"]+)"/g)) {
      if (link.startsWith('https://')) continue;
      const [address, hash] = link.split('#');
      const target = address === '' ? path : address.replace(/\?.*$/, '').replace(BASE, '');
      if (/\.\w+$/.test(target)) {
        expect(existsSync(`public/${target}`), link).toBe(true);
        continue;
      }
      expect(pages.has(target) || target === '404', link).toBe(true);
      if (hash && hash !== 'home') expect(ids(target === '404' ? html : pages.get(target)!), link).toContain(hash);
    }
  });

  it.each([...pages])('%s has pictures that exist and say what they show', (_, html) => {
    for (const image of html.match(/<img [^>]*>/g) ?? []) {
      expect(image).toMatch(/ alt="/);
      expect(image).toMatch(/ width="\d+" height="\d+"/);
      for (const address of all(image, /(?:src="|, |srcSet=")([^" ]+\.(?:webp|svg))/gi)) {
        const file = address.replace(BASE, '/').replace(/^\//, '');
        if (address !== files.portrait) expect(existsSync(file) || existsSync(`public/${file}`), address).toBe(true);
      }
    }
  });

  it('are all in the map for search engines and in the text for assistants', () => {
    expect(all(sitemap(), /<loc>([^<]+)<\/loc>/g)).toEqual([...pages.keys()].map((path) => SITE + path));
    for (const [, address] of sitemap().matchAll(/<image:loc>.*?(pictures\/[^<]+)</g)) expect(existsSync(`public/${address}`)).toBe(true);
    for (const path of pages.keys()) expect(llms()).toContain(`(${SITE}${path})`);
    for (const [question] of QUESTIONS) expect(llms()).toContain(question);
    expect(robots()).toContain(`${SITE}sitemap.xml`);
    expect(notFoundPage(BASE, files)).toContain('noindex');
  });

  it('are chapters with a time, and every chapter is on the page', () => {
    for (const { id } of CHAPTERS) expect(front).toContain(`id="${id}"`);
  });

  it('show pictures of the installed app that have the promised size', () => {
    const { screenshots } = JSON.parse(readFileSync('public/manifest.webmanifest', 'utf8'));
    for (const { src, sizes } of screenshots) {
      const file = readFileSync(`public/${src}`);
      // The header of a WebP file with one lossy picture
      const at = file.indexOf('VP8 ') + 14;
      expect(`${file.readUInt16LE(at) & 0x3fff}x${file.readUInt16LE(at + 2) & 0x3fff}`, src).toBe(sizes);
    }
  });
});

describe('the film', () => {
  const html = pages.get('film/')!;

  it('has a time for every part, one after the other, and every word to read', () => {
    const times = MISSIONS.map(([at]) => at);
    expect(times).toEqual([...times].sort((a, b) => a - b));
    expect(times.at(-1)!).toBeLessThan(FILM.seconds);
    const text = visible(html);
    for (const [at, name, words] of MISSIONS) {
      expect(html).toContain(`data-at="${at}"`);
      expect(text).toContain(name);
      expect(text).toContain(words);
    }
  });

  it.each(FILM.sources)('$src is as long as the pages say, and starts to play before all of it is there', ({ src, type }) => {
    const file = readFileSync(`public/${src}`);
    const header = file.indexOf('mvhd');
    expect(header).toBeGreaterThan(0);
    expect(header).toBeLessThan(file.indexOf('mdat'));
    expect(file.readUInt32BE(header + 20) / file.readUInt32BE(header + 16)).toBeCloseTo(FILM.seconds, 0);
    // Nobody should wait for it on a slow phone
    expect(file.length).toBeLessThan(src === FILM.file ? 30e6 : 40e6);
    expect(html).toContain(src);
    // A wrong name of the format would leave good browsers without the sharp film
    const av1 = file.indexOf('av1C');
    expect(av1 > 0).toBe(type.includes('av01'));
    if (av1 > 0) {
      const [profile, level] = [file[av1 + 5] >> 5, file[av1 + 5] & 31];
      expect(type).toContain(`av01.${profile}.${String(level).padStart(2, '0')}M.08`);
    }
  });

  it('can be found in a list of search results, with its parts', () => {
    const [data] = all(html, /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g).map((text) => JSON.parse(text));
    const film = (data['@graph'] as { '@type': string }[]).find((part) => part['@type'] === 'VideoObject') as unknown as {
      duration: string;
      contentUrl: string;
      hasPart: { startOffset: number; endOffset: number }[];
    };
    expect(film.duration).toBe('PT5M4S');
    expect(film.contentUrl).toBe(SITE + FILM.file);
    expect(film.hasPart).toHaveLength(MISSIONS.length);
    for (const { startOffset, endOffset } of film.hasPart) expect(endOffset).toBeGreaterThan(startOffset);
    expect(sitemap()).toContain(`<video:content_loc>${SITE}${FILM.file}</video:content_loc>`);
  });
});

describe('the story of the maker', () => {
  it('has a time for every word, one after the other', () => {
    const words = PARTS.flatMap((part) => part.words);
    for (const [i, { at, takes }] of words.entries()) expect(at + takes).toBeLessThan(words[i + 1]?.at ?? SECONDS);
    expect(SECONDS).toBeLessThan(60);
    for (const [i, part] of PARTS.entries()) {
      expect(part.words[0].at).toBeGreaterThanOrEqual(part.start);
      if (i > 0) expect(part.start).toBeGreaterThan(PARTS[i - 1].words.at(-1)!.at);
    }
  });

  it('plays without any button', () => {
    const board = front.slice(front.indexOf('class="maker"'), front.indexOf('id="questions"'));
    expect(all(board, /<button [^>]*aria-label="([^"]+)"/g)).toEqual(['Say hello to Shalin Chaudhary']);
  });

  it('shows the marked words in yellow, and no stars', () => {
    const words = PARTS.flatMap((part) => part.words);
    expect(words.filter((word) => word.isYellow).map((word) => word.text)).toEqual([
      ...['Shalin.', 'Too', 'fast', 'too', 'slow', 'forgotten', 'my', 'own.', 'press', 'play.'],
    ]);
    expect(words.some((word) => word.text.includes('*'))).toBe(false);
  });
});
