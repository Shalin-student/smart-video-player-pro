import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { CircleHelp, LayoutGrid, LocateFixed, Menu, Minus, Orbit, Plus, Search, Star as StarIcon, Telescope as TelescopeIcon, X } from 'lucide-react';
import { writtenPages } from '../notebook/pages';
import { useMedia } from '../app/useMedia';
import '../styles/universe.css';
import type { AppView, PlayerAppState } from '../types/player';
import type { LastLook } from './journey';
import type { Spot } from './layout';
import { lookOf } from './looks';
import type { Target } from './pick';
import { Cluster, clusterOf, Moon, searchSky, skyOf, Star, starOf } from './sky';
import { MOONS, StarCard, STATES } from './StarCard';
import { Telescope } from './Telescope';

interface UniverseViewProps {
  state: PlayerAppState;
  /** A window lies over this page: it gets the keys. */
  isCovered: boolean;
  onOpen: (playlistId: string, videoId: string, how: { at?: number; play?: boolean; page?: number }) => void;
  onNavigate: (view: AppView) => void;
  /** Taara has a new place in a playlist. */
  onTravelled: (playlistId: string, look: LastLook) => void;
  onOpenImport: () => void;
  onOpenQuickMenu: () => void;
}

/** The card shows this lecture, or one of its moons. */
interface Shown {
  videoId: string;
  moon: number | null;
  isPinned: boolean;
}

const MOST_RESULTS = 7;
const isStar = (hit: Star | Cluster): hit is Star => 'video' in hit;
const isLit = (star: Star) => star.state === 'done' || star.state === 'earned';

/** The lectures that were bright at the last look. A new one flares up. */
let litBefore: Set<string> | null = null;

const VISIT = 'svpp-universe-seen';
/** The first time, the page says what the stars mean. */
function isNewHere(): boolean {
  try {
    return localStorage.getItem(VISIT) === null;
  } catch {
    return false;
  }
}
function rememberVisit(): void {
  try {
    localStorage.setItem(VISIT, '1');
  } catch {
    // A private window without storage: then it is said again next time
  }
}

/** The whole library as a sky: playlists are constellations, lectures are stars that light up when they are finished. */
export const UniverseView: React.FC<UniverseViewProps> = ({ state, isCovered, onOpen, onNavigate, onTravelled, onOpenImport, onOpenQuickMenu }) => {
  const { playlists, bookmarks, pdfQueue, dailyStats, activePlaylistId, activeVideoId, game, settings } = state;
  const isUpright = useMedia('(max-aspect-ratio: 4/5)');
  const isWide = useMedia('(min-aspect-ratio: 5/4)');
  const wide = isUpright ? 0.6 : isWide ? 1.7 : 1;
  const sky = useMemo(
    () => skyOf({ playlists, bookmarks, pdfQueue, dailyStats }, wide, writtenPages),
    [playlists, bookmarks, pdfQueue, dailyStats, wide]
  );
  const isStill = useMedia('(prefers-reduced-motion: reduce)');
  const hasMouse = useMedia('(hover: hover)');

  const canvas = useRef<HTMLCanvasElement | null>(null);
  const head = useRef<HTMLDivElement | null>(null);
  const count = useRef<HTMLSpanElement | null>(null);
  const tools = useRef<HTMLDivElement | null>(null);
  const card = useRef<HTMLDivElement | null>(null);
  const field = useRef<HTMLInputElement | null>(null);
  const telescope = useRef<Telescope | null>(null);

  const [shown, setShown] = useState<Shown | null>(null);
  const [query, setQuery] = useState('');
  const [marked, setMarked] = useState(0);
  const [listOpen, setListOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(isNewHere);
  const showHelp = (on: boolean) => {
    setHelpOpen(on);
    if (!on) rememberVisit();
  };

  /* ---------- What a click does ---------- */

  const watch = (star: Star) => {
    const cluster = clusterOf(sky, star);
    if (cluster) onOpen(cluster.playlist.id, star.video.id, { play: true });
  };
  const visit = (star: Star, moon: Moon) => {
    const cluster = clusterOf(sky, star);
    if (cluster) onOpen(cluster.playlist.id, star.video.id, moon.time === null ? { page: moon.page } : { at: moon.time, play: true });
  };
  const unpin = useCallback(() => {
    setShown(null);
    telescope.current?.setLight(null);
  }, []);
  const events = useRef({ hover: (_: Target | null) => {}, choose: (_: Target, __: boolean) => {}, sun: () => {}, travelled: onTravelled });
  events.current = {
    hover: (target) =>
      setShown((now) => {
        if (now?.isPinned && target !== null) return now;
        if (!target || target.kind === 'cluster') {
          if (now?.isPinned) telescope.current?.setLight(null);
          return null;
        }
        return { videoId: target.star.video.id, moon: target.kind === 'moon' ? target.star.moons.indexOf(target.moon) : null, isPinned: false };
      }),
    choose: (target, byFinger) => {
      if (target.kind === 'cluster') {
        unpin();
        telescope.current?.showCluster(target.cluster);
      } else if (target.kind === 'moon') visit(target.star, target.moon);
      // A finger covers the star. The card shows first what it is
      else if (byFinger && shown?.videoId !== target.star.video.id) setShown({ videoId: target.star.video.id, moon: null, isPinned: true });
      else watch(target.star);
    },
    sun: () => onNavigate('rank'),
    travelled: onTravelled,
  };

  /* ---------- The telescope ---------- */

  /** What the search and the buttons cover: the names of the playlists and the card stay clear of it. */
  const cover = useRef({ head: 0, side: 0 });
  const place = useCallback((at: Spot, radius: number) => {
    const el = card.current;
    const sheet = el?.parentElement;
    if (!el || !sheet) return;
    const [width, height] = [el.offsetWidth, el.offsetHeight];
    const gap = radius * 2.9 + 12;
    const end = sheet.clientWidth - cover.current.side - 8;
    const right = at.x + gap + width < end || at.x < end / 2;
    const x = Math.max(8, Math.min(end - width, right ? at.x + gap : at.x - gap - width));
    const y = Math.max(cover.current.head + 8, Math.min(sheet.clientHeight - height - 8, at.y - height / 2));
    el.style.translate = `${Math.round(x)}px ${Math.round(y)}px`;
  }, []);

  useLayoutEffect(() => {
    const scope = new Telescope(canvas.current!, lookOf(document.documentElement.dataset.theme ?? ''), {
      onHover: (target) => events.current.hover(target),
      onChoose: (target, byFinger) => events.current.choose(target, byFinger),
      onSun: () => events.current.sun(),
      onTravelled: (playlistId, look) => events.current.travelled(playlistId, look),
      onPlace: place,
    });
    telescope.current = scope;
    const measure = () => {
      const box = canvas.current!.getBoundingClientRect();
      const lower = [head.current, count.current].map((el) => (el ? el.getBoundingClientRect().bottom - box.top : 0));
      cover.current = { head: Math.max(...lower), side: tools.current ? box.right - tools.current.getBoundingClientRect().left : 0 };
      scope.setCover(cover.current.head, cover.current.side);
    };
    measure();
    const watcher = new ResizeObserver(measure);
    watcher.observe(canvas.current!);
    return () => {
      telescope.current = null;
      watcher.disconnect();
      scope.close();
    };
  }, [place]);

  const { theme } = settings;
  const palette = game?.wears.palette;
  useEffect(() => {
    // The page changes its colours first
    const later = window.setTimeout(() => telescope.current?.setLook(lookOf(theme)), 0);
    return () => window.clearTimeout(later);
  }, [theme, palette]);

  const rating = game?.rating ?? null;
  useLayoutEffect(() => telescope.current?.set({ isStill, activeVideoId }), [isStill, activeVideoId]);
  useLayoutEffect(() => telescope.current?.setRating(rating), [rating]);

  const opened = useRef<Telescope | null>(null);
  useLayoutEffect(() => {
    const scope = telescope.current!;
    const isFirst = opened.current !== scope;
    opened.current = scope;
    scope.setSky(sky);
    const home = sky.clusters.find((cluster) => cluster.playlist.id === activePlaylistId) ?? null;
    const isRunning = scope.setTraveller(home, activeVideoId);
    // Taara lights the stars of her playlist herself. New ones in other playlists flare up
    const lit = sky.clusters.flatMap((cluster) => (cluster === home ? [] : cluster.stars.filter(isLit)));
    const fresh = litBefore ? lit.filter((star) => !litBefore!.has(star.video.id)) : [];
    litBefore = new Set(sky.clusters.flatMap((cluster) => cluster.stars.filter(isLit).map((star) => star.video.id)));
    if (isFirst) scope.arrive();
    if (isRunning) scope.followTraveller(isFirst ? 1500 : 900);
    else if (isFirst && fresh.length > 0) scope.showCluster(clusterOf(sky, fresh[fresh.length - 1])!, 1500);
    if (fresh.length > 0) scope.ignite(fresh.map((star) => star.video.id).slice(-12), isFirst ? 1450 : 200);
  }, [sky, activePlaylistId, activeVideoId]);

  /* ---------- Search ---------- */

  const found = useMemo(() => searchSky(sky, query), [sky, query]);
  const results = found.best.slice(0, MOST_RESULTS);
  const isSearching = listOpen && query.trim() !== '';
  useEffect(() => telescope.current?.set({ found: isSearching ? found : null }), [isSearching, found]);
  const focusOn = (hit: Star | Cluster | undefined) => {
    if (!hit) return;
    setListOpen(false);
    field.current?.blur();
    if (isStar(hit)) {
      setShown({ videoId: hit.video.id, moon: null, isPinned: true });
      telescope.current?.showStar(hit);
      telescope.current?.setLight(hit);
    } else {
      unpin();
      telescope.current?.showCluster(hit);
    }
  };

  /* ---------- The card ---------- */

  const star = shown ? starOf(sky, shown.videoId) : null;
  const cluster = star ? clusterOf(sky, star) : undefined;
  useLayoutEffect(() => telescope.current?.setCarded(star), [star, shown]);
  const isPinned = Boolean(star && shown?.isPinned);
  useEffect(() => {
    if (isPinned && hasMouse) card.current?.querySelector<HTMLElement>('.btn')?.focus({ preventScroll: true });
  }, [isPinned, hasMouse, shown?.videoId]);

  /* ---------- Keys ---------- */

  const active = sky.clusters.find((one) => one.playlist.id === activePlaylistId) ?? sky.clusters[0];
  const showAll = () => {
    unpin();
    telescope.current?.showAll();
  };
  const showActive = () => {
    unpin();
    if (active) telescope.current?.showCluster(active);
  };
  const keys = useRef((_: KeyboardEvent) => {});
  keys.current = (event) => {
    if (isCovered || event.ctrlKey || event.metaKey || event.altKey) return;
    const isTyping = event.target === field.current;
    if (event.key === 'Escape') {
      event.preventDefault();
      if (isTyping || isSearching) {
        setQuery('');
        setListOpen(false);
        field.current?.blur();
      } else if (isPinned) unpin();
      else if (helpOpen) showHelp(false);
      else onNavigate('home');
      return;
    }
    if (isTyping) return;
    const scope = telescope.current;
    const run = {
      ArrowLeft: () => scope?.move(1.7, 0),
      ArrowRight: () => scope?.move(-1.7, 0),
      ArrowUp: () => scope?.move(0, 1.7),
      ArrowDown: () => scope?.move(0, -1.7),
      '+': () => scope?.zoom(1.5),
      '=': () => scope?.zoom(1.5),
      '-': () => scope?.zoom(1 / 1.5),
      '0': showAll,
      f: showActive,
      '/': () => field.current?.focus(),
    }[event.key];
    if (!run) return;
    event.preventDefault();
    run();
  };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => keys.current(event);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const all = sky.clusters.reduce((sum, one) => sum + one.stars.length, 0);
  const finished = sky.clusters.reduce((sum, one) => sum + one.finished, 0);
  const name = `Star map of ${sky.clusters.length} playlists with ${all} lectures. ${finished} are finished. With the search field, you can open them with the keyboard.`;

  return (
    <div className="universe" data-testid="universe">
      <canvas ref={canvas} role="img" aria-label={name} />

      <div className="universe-head" ref={head}>
        <div className="segment universe-switch" role="group" aria-label="How to show the library">
          <button type="button" aria-pressed="false" aria-label="Cards" onClick={() => onNavigate('home')}>
            <LayoutGrid size={16} /> <span>Cards</span>
          </button>
          <button type="button" aria-pressed="true" aria-label="Universe">
            <Orbit size={16} /> <span>Universe</span>
          </button>
        </div>
        {all > 0 && (
          <div className="universe-search" role="search">
            <Search size={18} />
            <input
              ref={field}
              value={query}
              placeholder="Find a lecture or playlist"
              aria-label="Find a lecture or playlist"
              onFocus={() => {
                unpin();
                setListOpen(true);
              }}
              onChange={(event) => {
                setQuery(event.target.value);
                setMarked(0);
                setListOpen(true);
              }}
              onKeyDown={(event) => {
                const by = { ArrowDown: 1, ArrowUp: -1 }[event.key];
                if (by && results.length > 0) {
                  event.preventDefault();
                  setMarked((now) => (now + by + results.length) % results.length);
                } else if (event.key === 'Enter') {
                  // The button of the card gets the focus. It must not feel this key too
                  event.preventDefault();
                  focusOn(results[marked]);
                }
              }}
            />
            {query && (
              <button
                type="button"
                aria-label="Clear the search"
                onClick={() => {
                  setQuery('');
                  unpin();
                }}
              >
                <X size={17} />
              </button>
            )}
            {isSearching && (
              <ul className="universe-results card" data-testid="universe-results">
                {results.map((hit, i) => {
                  const own = isStar(hit) ? clusterOf(sky, hit) : hit;
                  return (
                    <li key={isStar(hit) ? hit.video.id : hit.playlist.id}>
                      <button
                        type="button"
                        className={i === marked ? 'is-marked' : ''}
                        onPointerEnter={() => setMarked(i)}
                        onClick={() => focusOn(hit)}
                      >
                        {isStar(hit) ? <StarIcon size={16} fill={isLit(hit) ? 'currentColor' : 'none'} /> : <Orbit size={16} />}
                        <span className="is-cut">{isStar(hit) ? hit.video.title : hit.playlist.name}</span>
                        <small className="is-cut">{isStar(hit) ? own?.playlist.name : `${hit.finished}/${hit.stars.length}`}</small>
                      </button>
                    </li>
                  );
                })}
                {results.length === 0 && <li className="universe-none">Nothing found</li>}
                {found.best.length > MOST_RESULTS && <li className="universe-none">{found.best.length - MOST_RESULTS} more shine in the sky</li>}
              </ul>
            )}
          </div>
        )}
        {all > 0 && (
          <span className="universe-count" title="Finished lectures" ref={count}>
            <StarIcon size={16} fill="currentColor" />
            <b className="num">{finished}</b> of <b className="num">{all}</b> <span>stars lit</span>
          </span>
        )}
        <button type="button" className="btn is-icon" onClick={onOpenQuickMenu} aria-label="Open menu">
          <Menu size={19} strokeWidth={2.5} />
        </button>
      </div>

      {all > 0 ? (
        <>
          <div className="universe-tools" ref={tools}>
            <button type="button" className="btn is-yellow" onClick={showActive} title="My playlist (F)">
              <LocateFixed size={18} /> <span>My playlist</span>
            </button>
            <button type="button" className="btn" onClick={showAll} title="Whole sky (0)">
              <TelescopeIcon size={18} /> <span>Whole sky</span>
            </button>
            <span className="universe-zoom">
              <button type="button" className="btn is-icon" onClick={() => telescope.current?.zoom(1.6)} aria-label="Nearer" title="Nearer (+)">
                <Plus size={19} strokeWidth={2.8} />
              </button>
              <button
                type="button"
                className="btn is-icon"
                onClick={() => telescope.current?.zoom(1 / 1.6)}
                aria-label="Farther away"
                title="Farther away (-)"
              >
                <Minus size={19} strokeWidth={2.8} />
              </button>
              <button
                type="button"
                className="btn is-icon"
                aria-expanded={helpOpen}
                aria-label="What the stars mean"
                title="What the stars mean"
                onClick={() => showHelp(!helpOpen)}
              >
                <CircleHelp size={19} strokeWidth={2.4} />
              </button>
            </span>
          </div>
          {helpOpen && !isPinned && (
            <div className="universe-legend card" data-testid="universe-legend">
              <div>
                {(['dim', 'going', 'done', 'earned'] as const).map((id) => (
                  <span key={id}>
                    <i className={`star-sign is-${id}`} /> {STATES[id]}
                  </span>
                ))}
              </div>
              <div>
                {(['note', 'cut', 'page', 'picture'] as const).map((id) => (
                  <span key={id}>
                    <i className={`moon is-${id}`} /> {MOONS[id][0]}
                  </span>
                ))}
              </div>
              <p>
                {hasMouse
                  ? 'Pull the sky to move it. The wheel makes it larger. A click on a star starts the lecture, a click on a moon jumps to your note.'
                  : 'Pull the sky to move it. Two fingers make it larger. Tap a star to see its lecture and your notes.'}
              </p>
              <button type="button" onClick={() => showHelp(false)} aria-label="Close">
                <X size={18} strokeWidth={2.6} />
              </button>
            </div>
          )}
        </>
      ) : (
        <div className="universe-empty card card-pad">
          <h1>Your universe is still dark</h1>
          <p>Every playlist becomes a constellation, and every lecture a star. It lights up when you finish it.</p>
          <button type="button" className="btn is-yellow" onClick={onOpenImport}>
            <Plus size={18} strokeWidth={3} /> Add the first playlist
          </button>
        </div>
      )}

      {star && cluster && shown && (
        <div
          ref={card}
          className={`star-card card ${isPinned ? 'is-pinned' : ''}`}
          role={isPinned ? 'dialog' : 'tooltip'}
          aria-label={star.video.title}
          data-testid="star-card"
        >
          <StarCard
            star={star}
            cluster={cluster}
            moon={shown.moon === null ? null : (star.moons[shown.moon] ?? null)}
            isPinned={isPinned}
            onWatch={() => watch(star)}
            onMoon={(moon) => visit(star, moon)}
            onClose={unpin}
          />
        </div>
      )}
    </div>
  );
};
