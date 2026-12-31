import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { clock } from './chapters';
import type { GuidePage } from './guides';
import { Foot, Play, Top } from './parts';

/*
 * A page that answers one question. It is a lecture too: every part has the time at which a reader gets there, and the list of the
 * parts looks like the list of lectures in the app.
 */

const WORDS_PER_SECOND = 3.4;
const secondsOf = (html: string) =>
  html
    .replace(/<[^>]+>/g, ' ')
    .split(/\s+/)
    .filter(Boolean).length / WORDS_PER_SECOND;
const idOf = (title: string) =>
  title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

interface Part {
  id: string;
  title: string;
  html: string;
  at: number;
}

/** Cuts the text at its headings. What stands before the first one is the beginning. */
function partsOf(html: string, first: string): Part[] {
  let at = 0;
  const parts: Part[] = [];
  for (const part of html.split(/(?=<h2[ >])/)) {
    if (!part.startsWith('<h2')) {
      parts.push({ id: idOf(first), title: first, html: part, at });
      at += secondsOf(part);
      continue;
    }
    const [, attributes, title] = /^<h2([^>]*)>(.*?)<\/h2>/s.exec(part)!;
    const plain = title.replace(/<[^>]+>/g, '');
    parts.push({ id: /id="([^"]+)"/.exec(attributes)?.[1] ?? idOf(plain), title: plain, html: part.slice(part.indexOf('</h2>') + 5), at });
    at += secondsOf(part);
  }
  return parts;
}

interface PageProps {
  base: string;
  pages: [address: string, name: string][];
  portrait: string;
}

export const Article: React.FC<PageProps & { page: GuidePage; next: GuidePage }> = ({ page, next, base, pages, portrait }) => {
  const body = renderToStaticMarkup(<>{page.body({ base, files: base })}</>);
  const questions = renderToStaticMarkup(
    <>
      <h2 id="questions">Questions</h2>
      {page.questions.map(([question, answer]) => (
        <React.Fragment key={question}>
          <h3>{question}</h3>
          <p>{answer}</p>
        </React.Fragment>
      ))}
    </>
  );
  const parts = partsOf(body + questions, page.hasFilm ? 'The film' : 'The steps');
  const total = secondsOf(body + questions);
  return (
    <div className={`w g is-${page.colour}`}>
      <a className="w-skip" href="#main">
        Skip to the text
      </a>
      <Top base={base} files={base} links={pages.slice(0, 5)} label="More pages" appAddress={`${base}#home`} />
      <main id="main">
        <header className="g-head">
          <div>
            <nav aria-label="Where you are">
              <ol>
                <li>
                  <a href={`${base}?about`}>Smart Video Player Pro</a>
                </li>
                <li aria-current="page">{page.name}</li>
              </ol>
            </nav>
            <h1>{page.h1}</h1>
            <p className="w-lead">{page.lead}</p>
          </div>
        </header>
        <div className="g-desk">
          <nav className="g-list" aria-label="On this page">
            <p>
              <Play /> <span className="w-mono">{clock(total)}</span>
            </p>
            <ol>
              {parts.map(({ id, title, at }) => (
                <li key={id}>
                  <a href={`#${id}`}>
                    <span className="w-mono">{clock(at)}</span> <span dangerouslySetInnerHTML={{ __html: title }} />
                  </a>
                </li>
              ))}
            </ol>
          </nav>
          <article className="g-paper">
            {parts.map(({ id, title, html, at }) => (
              <section key={id} id={id}>
                <a className="g-time" href={`#${id}`} aria-hidden="true" tabIndex={-1}>
                  <Play /> {clock(at)}
                </a>
                <h2 dangerouslySetInnerHTML={{ __html: title }} />
                <div dangerouslySetInnerHTML={{ __html: html }} />
              </section>
            ))}
          </article>
        </div>
      </main>
      <section className="w-end" aria-label="Go on">
        <p>Up next</p>
        <h2>
          <a href={base + next.path}>{next.name}</a>
        </h2>
        <a className="w-btn is-yellow is-big" href={`${base}#home`}>
          <Play /> Or open the app
        </a>
      </section>
      <Foot links={pages} portrait={portrait} story={`${base}?about#maker`} />
    </div>
  );
};

export const NotFound: React.FC<PageProps> = ({ base, pages, portrait }) => (
  <div className="w g is-yellow">
    <Top base={base} files={base} links={pages} label="More pages" appAddress={`${base}#home`} />
    <main id="main" className="g-lost">
      <p className="w-mono">4:04</p>
      <h1>This second is not in the lecture.</h1>
      <p className="w-lead">The page that you are looking for does not exist, or it has moved. Your playlists and notes are where they always are.</p>
      <div className="w-go">
        <a className="w-btn is-yellow is-big" href={`${base}#home`}>
          <Play /> Open the app
        </a>
        <a className="w-btn is-big" href={`${base}?about`}>
          To the front page
        </a>
      </div>
    </main>
    <Foot links={pages} portrait={portrait} story={`${base}?about#maker`} />
  </div>
);
