import React from 'react';

/* What every public page has: the bar at the top, pictures of the app, and the end. */

export const Play = () => (
  <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
    <path d="M5 2.500v15L17.500 10z" fill="currentColor" />
  </svg>
);

/** A picture of the app. The small file is for phones. `files` is the address of the folder `public`. */
export const Shot: React.FC<{ name: string; alt: string; files: string; sizes?: string }> = ({
  name,
  alt,
  files,
  sizes = '(max-width: 760px) 94vw, 1280px',
}) => (
  <img
    src={`${files}pictures/${name}.webp`}
    srcSet={`${files}pictures/${name}-small.webp 720w, ${files}pictures/${name}.webp 1440w`}
    sizes={sizes}
    width="1440"
    height="810"
    alt={alt}
    loading="lazy"
    decoding="async"
  />
);

/** `links` lead to the parts of this page or to other pages. */
export const Top: React.FC<{ base: string; files: string; links: [address: string, name: string][]; label: string; appAddress: string }> = ({
  base,
  files,
  links,
  label,
  appAddress,
}) => (
  <header className="w-top">
    <a className="w-logo" href={base}>
      <img src={`${files}logo.svg`} width="34" height="34" alt="" fetchPriority="low" />
      <span>
        Smart Video Player <b>Pro</b>
      </span>
    </a>
    <nav aria-label={label}>
      {links.map(([address, name]) => (
        <a key={address} href={address}>
          {name}
        </a>
      ))}
    </nav>
    <a className="w-btn is-yellow" href={appAddress} data-open>
      Open the app
    </a>
  </header>
);

/** At the end of every page: the other pages, and who made this, with a link to his story. */
export const Foot: React.FC<{ links: [address: string, name: string][]; portrait: string; story: string }> = ({ links, portrait, story }) => (
  <footer className="w-foot">
    <nav aria-label="More pages">
      {links.map(([address, name]) => (
        <a key={address} href={address}>
          {name}
        </a>
      ))}
    </nav>
    <a className="w-by" href={story}>
      <img src={portrait} width="112" height="112" alt="" loading="lazy" decoding="async" />
      <span>
        <b>Watch Shalin’s story</b>
        <small>© 2026 · made with ❤️ and ☕ by Shalin</small>
      </span>
    </a>
  </footer>
);
