import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  Command,
  Film,
  Flame,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  LogOut,
  Menu,
  Orbit,
  Play,
  Plus,
  Search,
  Sliders,
  Trash2,
  X,
} from 'lucide-react';
import { openDay } from '../game/engine';
import { skillOf } from '../game/skills';
import type { GameState } from '../game/types';
import { calculateStreaks, createDefaultState } from '../lib/storage';
import { isApp } from '../phone/bridge';
import { NewVersion } from '../phone/NewVersion';
import '../styles/home.css';
import { AppView, Bookmark, DailyWatchStats, HubCustomization, Playlist, StudioProfile, VideoItem } from '../types/player';
import { formatDurationHuman, formatTime, getVideoDisplayMeta } from '../utils/format';
import { DigitalClock } from './DigitalClock';
import { RankStrip } from './rank/RankStrip';
import { Select } from './Select';

type HomeFilter = 'all' | 'local' | 'in_progress' | 'notes';
type HomeSort = 'recent' | 'az' | 'progress' | 'videos';

interface HomeViewProps {
  playlists: Playlist[];
  activePlaylistId: string;
  activeVideoId: string;
  bookmarks: Bookmark[];
  dailyStats: Record<string, DailyWatchStats>;
  game: GameState | undefined;
  dailyGoalMinutes: number;
  profile: StudioProfile;
  hub: HubCustomization;
  /** Lectures planned for today that are not finished. */
  plannedToday: number;
  /** Flashcards to repeat today. */
  dueCards: number;
  onOpenVideo: (playlistId: string, videoId: string, play?: boolean) => void;
  onOpenPlaylistAnalytics: (playlistId: string) => void;
  onEditPlaylist: (playlistId: string) => void;
  onDeletePlaylist: (playlistId: string) => void;
  onOpenImport: () => void;
  onDropFiles: (files: FileList) => void;
  onOpenCustomize: (tab: 'hub' | 'profile') => void;
  onOpenSignIn: () => void;
  onOpenQuickMenu: () => void;
  onOpenCommandPalette: () => void;
  onOpenCards: () => void;
  onNavigate: (view: AppView) => void;
}

const PAGE_SIZE = 24;
const FILTERS: [HomeFilter, string][] = [
  ['all', 'All'],
  ['in_progress', 'In progress'],
  ['notes', 'With notes'],
  ['local', 'On my device'],
];

const started = (v: VideoItem) => v.lastPosition > 1 || v.watchTime > 0 || v.completed;
const doneShare = (p: Playlist) => (p.videos.length > 0 ? p.videos.filter((v) => v.completed).length / p.videos.length : 0);
/** Older versions wrote such texts by themselves. They say nothing to the student. */
const isAutoText = (text: string) => /persistent local folder|direct external video|youtube study playlist|copyright-free/i.test(text);

/** A new library gets its game a moment after the first picture. This one has the same size, so nothing moves then. */
const firstGame = () => openDay(createDefaultState(), new Date()).game;

/** The lecture that the student watched last, or null for a new library. */
function findContinue(playlists: Playlist[], playlistId: string, videoId: string): { playlist: Playlist; video: VideoItem } | null {
  const ordered = [...playlists].sort((a, b) => Number(b.id === playlistId) - Number(a.id === playlistId));
  for (const playlist of ordered) {
    const video =
      [videoId, playlist.lastVideoId].map((id) => playlist.videos.find((v) => v.id === id && started(v))).find(Boolean) ??
      playlist.videos.find(started);
    if (video) return { playlist, video };
  }
  return null;
}

export const HomeView: React.FC<HomeViewProps> = (p) => {
  const { playlists, bookmarks, hub, profile } = p;
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<HomeFilter>('all');
  const [sort, setSort] = useState<HomeSort>('recent');
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [dropping, setDropping] = useState(false);
  useEffect(() => setLimit(PAGE_SIZE), [query, filter, sort]);

  const { dailyStats, game } = p;
  const frozen = game?.frozen;
  const streaks = useMemo(() => calculateStreaks(dailyStats, undefined, undefined, frozen), [dailyStats, frozen]);
  const levels = useMemo(() => new Map(playlists.map((pl) => [pl.id, skillOf(pl, dailyStats).level])), [playlists, dailyStats]);
  const minutes = Math.floor(streaks.todaySeconds / 60);
  const goal = p.dailyGoalMinutes > 0 ? Math.min(100, Math.round((minutes / p.dailyGoalMinutes) * 100)) : 0;
  const next = useMemo(() => findContinue(playlists, p.activePlaylistId, p.activeVideoId), [playlists, p.activePlaylistId, p.activeVideoId]);

  const shown = useMemo(() => {
    const words = query.trim().toLowerCase();
    const withNotes = new Set(bookmarks.map((b) => b.playlistId));
    const list = playlists.filter((pl) => {
      if (words && ![pl.name, pl.description, ...pl.videos.map((v) => v.title)].some((text) => text.toLowerCase().includes(words))) return false;
      if (filter === 'local') return pl.videos.some((v) => v.sourceType === 'local');
      if (filter === 'in_progress') return pl.videos.some(started) && doneShare(pl) < 1;
      if (filter === 'notes') return withNotes.has(pl.id) || pl.videos.some((v) => v.whiteboardPages?.length);
      return true;
    });
    if (sort === 'az') list.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
    if (sort === 'videos') list.sort((a, b) => b.videos.length - a.videos.length);
    if (sort === 'progress') list.sort((a, b) => doneShare(b) - doneShare(a));
    return list;
  }, [playlists, bookmarks, query, filter, sort]);

  return (
    <div className="home">
      <header className="home-head">
        <div className="home-title">
          <h1>{hub.hubTitle || 'My playlists'}</h1>
          <p>{hub.hubSubtitle || 'Your private study place. Your videos stay on your device.'}</p>
        </div>
        <DigitalClock variant="hero" />
        <div className="home-me">
          <button className="btn is-yellow home-streak" onClick={() => p.onNavigate('analytics')} title="Study streak in days">
            <Flame size={20} fill="#ea580c" stroke="#7c2d12" />
            <span className="num">{streaks.current}</span>
            <small>day streak</small>
          </button>
          <button className="btn home-profile" onClick={() => p.onOpenCustomize('profile')} title="Profile, photo and PIN">
            {profile.avatarDataUrl ? <img src={profile.avatarDataUrl} alt="" /> : <span>{(profile.displayName || 'L')[0].toUpperCase()}</span>}
            <b className="is-cut">{profile.displayName || 'Learner'}</b>
          </button>
          <button className="btn is-icon home-lock" onClick={p.onOpenSignIn} aria-label="Lock the app">
            <LogOut size={17} />
          </button>
          <button className="btn is-icon" onClick={p.onOpenQuickMenu} aria-label="Open menu">
            <Menu size={19} strokeWidth={2.5} />
          </button>
        </div>

        <div className="home-actions">
          <button className="btn is-ink" onClick={p.onOpenImport}>
            <Plus size={17} strokeWidth={3} /> Add playlist
          </button>
          <button className="btn" onClick={() => p.onOpenCustomize('hub')}>
            <Sliders size={16} /> <span>Customize</span>
          </button>
          <button className="btn is-icon" onClick={() => p.onNavigate('docs')} aria-label="Guide and shortcuts">
            <BookOpen size={17} />
          </button>
        </div>
        <div className="home-search" role="search">
          <Search size={18} />
          <input
            value={query}
            placeholder="Search playlists and lectures"
            aria-label="Search playlists"
            onChange={(event) => setQuery(event.target.value)}
          />
          {query && (
            <button type="button" onClick={() => setQuery('')} aria-label="Clear the search">
              <X size={17} />
            </button>
          )}
          <button
            type="button"
            className="home-command"
            onClick={p.onOpenCommandPalette}
            title="Search everything (Ctrl+K)"
            aria-label="Search everything"
          >
            <Command size={16} strokeWidth={2.6} />
          </button>
        </div>
        <button className="btn is-mint home-progress" onClick={() => p.onNavigate('analytics')}>
          <BarChart3 size={17} strokeWidth={2.5} /> See my progress
        </button>
      </header>

      <section className="home-body">
        {isApp && <NewVersion />}
        <div className="today card">
          <button className="today-goal" onClick={() => p.onNavigate('analytics')}>
            <span>
              <Clock size={16} /> Today <b className="num">{minutes}</b> of <b className="num">{p.dailyGoalMinutes}</b> min
            </span>
            <span className="meter">
              <span style={{ width: `${goal}%` }} />
            </span>
          </button>
          <button className={`chip ${p.plannedToday > 0 ? 'is-yellow' : ''}`} onClick={() => p.onNavigate('planning')}>
            <Calendar size={15} /> {p.plannedToday > 0 ? `${p.plannedToday} planned today` : 'Plan today'}
          </button>
          <button className={`chip ${p.dueCards > 0 ? 'is-mint' : ''}`} onClick={p.onOpenCards}>
            <Layers size={15} /> {p.dueCards > 0 ? `${p.dueCards} ${p.dueCards === 1 ? 'card' : 'cards'} to repeat` : 'Flashcards'}
          </button>
        </div>

        <RankStrip game={game ?? firstGame()} dailyStats={dailyStats} onOpen={() => p.onNavigate('rank')} isWaiting={!game} />

        {hub.showContinueBanner && next && (
          <div className="continue card">
            <div className="continue-text">
              <small>Continue · {next.playlist.name}</small>
              <strong>{next.video.title}</strong>
              <span className="num">
                {formatTime(next.video.lastPosition)}
                {next.video.duration > 0 && ` / ${formatTime(next.video.duration)}`}
              </span>
            </div>
            <button className="btn is-yellow" onClick={() => p.onOpenVideo(next.playlist.id, next.video.id, true)}>
              <Play size={16} fill="currentColor" /> Resume
            </button>
            {next.video.duration > 0 && (
              <span className="continue-part" style={{ width: `${Math.min(100, (next.video.lastPosition / next.video.duration) * 100)}%` }} />
            )}
          </div>
        )}

        {playlists.length > 0 && (
          <div className="home-tools">
            <div className="segment home-look" role="group" aria-label="How to show the library">
              <button type="button" aria-pressed="true">
                <LayoutGrid size={16} /> Cards
              </button>
              <button type="button" aria-pressed="false" onClick={() => p.onNavigate('universe')} title="Your library as a sky full of stars (Alt+7)">
                <Orbit size={16} /> Universe
              </button>
            </div>
            <div className="segment" role="group" aria-label="Show">
              {FILTERS.map(([id, label]) => (
                <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)}>
                  {label}
                  {id === 'all' && ` (${playlists.length})`}
                </button>
              ))}
            </div>
            {playlists.length >= 6 && (
              <Select
                small
                label="Sort playlists"
                value={sort}
                onChange={(value) => setSort(value as HomeSort)}
                options={[
                  { value: 'recent', label: 'Newest first' },
                  { value: 'az', label: 'A to Z' },
                  { value: 'progress', label: 'Most finished' },
                  { value: 'videos', label: 'Most lectures' },
                ]}
              />
            )}
          </div>
        )}

        <div className={`playlists ${hub.cardDensity === 'compact' ? 'is-compact' : ''}`}>
          {shown.slice(0, limit).map((pl) => (
            <PlaylistCard key={pl.id} playlist={pl} level={levels.get(pl.id) ?? 1} {...p} />
          ))}
          {!query && filter === 'all' && (
            <button
              type="button"
              className={`playlist-new ${dropping ? 'is-target' : ''}`}
              onClick={p.onOpenImport}
              onDragOver={(event) => {
                event.preventDefault();
                setDropping(true);
              }}
              onDragLeave={() => setDropping(false)}
              onDrop={(event) => {
                event.preventDefault();
                setDropping(false);
                if (event.dataTransfer.files.length > 0) p.onDropFiles(event.dataTransfer.files);
              }}
            >
              <Plus size={36} strokeWidth={2.6} />
              <strong>New playlist</strong>
              <span>Folder, videos or YouTube links</span>
            </button>
          )}
        </div>

        {shown.length > limit && (
          <button type="button" className="btn home-more" onClick={() => setLimit((n) => n + PAGE_SIZE)}>
            Show more ({shown.length - limit})
          </button>
        )}
        {playlists.length > 0 && shown.length === 0 && (
          <p className="home-empty">
            Nothing found.{' '}
            <button
              type="button"
              className="btn is-small"
              onClick={() => {
                setQuery('');
                setFilter('all');
              }}
            >
              Show all playlists
            </button>
          </p>
        )}
      </section>
    </div>
  );
};

type CardProps = { playlist: Playlist; level: number } & Pick<
  HomeViewProps,
  'onOpenVideo' | 'onOpenPlaylistAnalytics' | 'onEditPlaylist' | 'onDeletePlaylist'
>;

const PlaylistCard: React.FC<CardProps> = ({ playlist: pl, level, onOpenVideo, onOpenPlaylistAnalytics, onEditPlaylist, onDeletePlaylist }) => {
  const { videos } = pl;
  const done = videos.filter((v) => v.completed).length;
  const percent = Math.round(doneShare(pl) * 100);
  const length = videos.reduce((sum, v) => sum + v.duration, 0);
  const at = Math.max(
    0,
    videos.findIndex((v) => v.id === pl.lastVideoId)
  );
  const target = videos[at];
  const meta = target && getVideoDisplayMeta(target.title, at);
  const open = () => target && onOpenVideo(pl.id, target.id);
  const tool = (label: string, icon: React.ReactNode, run: () => void) => (
    <button type="button" className="btn is-icon is-small" title={label} aria-label={`${label}: ${pl.name}`} onClick={run}>
      {icon}
    </button>
  );
  return (
    <article className="playlist card">
      <button
        type="button"
        className="playlist-cover"
        onClick={open}
        aria-label={`Open ${pl.name}`}
        style={{ '--cover': pl.accentColor } as React.CSSProperties}
      >
        {pl.coverThumbnail ? (
          <img src={pl.coverThumbnail} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" />
        ) : (
          <Play size={34} fill="currentColor" />
        )}
      </button>
      <span className="playlist-level" title="Grows with every minute and every finished lecture">
        Level <b className="num">{level}</b>
      </span>
      <div className="playlist-tools">
        {tool('Progress', <BarChart3 size={16} />, () => onOpenPlaylistAnalytics(pl.id))}
        {tool('Edit', <ImageIcon size={16} />, () => onEditPlaylist(pl.id))}
        {tool('Delete', <Trash2 size={16} />, () => onDeletePlaylist(pl.id))}
      </div>
      <button type="button" className="playlist-body" onClick={open} tabIndex={-1}>
        <h2 title={pl.name}>{pl.name}</h2>
        <span className="playlist-chips">
          <span className="chip">
            <Film size={13} /> {videos.length} {videos.length === 1 ? 'lecture' : 'lectures'}
          </span>
          {length > 0 && (
            <span className="chip">
              <Clock size={13} /> {formatDurationHuman(length)}
            </span>
          )}
          <span className={`chip ${percent === 100 ? 'is-mint' : ''}`}>
            <CheckCircle2 size={13} /> {done}/{videos.length}
          </span>
        </span>
        {pl.description && !isAutoText(pl.description) && <span className="playlist-about">{pl.description}</span>}
        {meta && (
          <span className="playlist-next">
            <Play size={12} fill="currentColor" />
            <span className="is-cut">
              {meta.badge} · {meta.cleanTitle}
            </span>
          </span>
        )}
        <span className="playlist-progress">
          <span className="meter">
            <span style={{ width: `${percent}%` }} />
          </span>
          <b className="num">{percent}%</b>
        </span>
      </button>
    </article>
  );
};
