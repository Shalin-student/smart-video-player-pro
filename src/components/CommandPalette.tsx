import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Bookmark as BookmarkIcon, Play, Search, Sparkles, X } from 'lucide-react';
import '../styles/windows.css';
import { AppView, Bookmark, Playlist, ThemeMode } from '../types/player';
import { formatTime } from '../utils/format';

interface CommandPaletteProps {
  playlists: Playlist[];
  bookmarks: Bookmark[];
  canInstall: boolean;
  onClose: () => void;
  onJumpToVideo: (playlistId: string, videoId: string, timestamp?: number) => void;
  onNavigate: (view: AppView) => void;
  onOpenImport: () => void;
  onOpenCards: () => void;
  onTogether: () => void;
  onInstall: () => void;
  onSelectTheme: (theme: ThemeMode) => void;
  onSetSpeed: (rate: number) => void;
}

interface Entry {
  id: string;
  group: 'Commands' | 'Lectures' | 'Notes';
  title: string;
  note?: string;
  icon: React.ReactNode;
  run: () => void;
}

const MAX_LECTURES = 30;

/** Search in everything (Ctrl+K): lectures, notes and commands. */
export const CommandPalette: React.FC<CommandPaletteProps> = (p) => {
  const [query, setQuery] = useState('');
  const [at, setAt] = useState(0);
  const list = useRef<HTMLDivElement | null>(null);
  const { playlists, bookmarks } = p;

  const words = query.replace(/^>\s*/, '').trim().toLowerCase().split(/\s+/).filter(Boolean);
  const entries = useMemo<Entry[]>(() => {
    const fits = (text: string) => words.every((word) => text.toLowerCase().includes(word));
    const commands: [string, string, () => void][] = [
      ['Add lectures', 'import upload folder youtube', p.onOpenImport],
      ['Repeat flashcards', 'cards review', p.onOpenCards],
      ['Watch together', 'friends room code party chat sync draw', p.onTogether],
      ['My playlists', 'home library', () => p.onNavigate('home')],
      ['Knowledge Universe', 'star map sky constellation library stars', () => p.onNavigate('universe')],
      ['My progress', 'analytics dashboard heatmap storage backup', () => p.onNavigate('analytics')],
      ['Rank and quests', 'rating elo level badges milestones boss medals store friends share card monk', () => p.onNavigate('rank')],
      ['Study plan', 'planner schedule calendar', () => p.onNavigate('planning')],
      ['Guide and shortcuts', 'help docs keys', () => p.onNavigate('docs')],
      ...[1, 1.25, 1.5, 1.75, 2].map((rate): [string, string, () => void] => [`Speed ${rate}×`, 'playback fast slow', () => p.onSetSpeed(rate)]),
      ['Theme: Neobrutalism', 'neo yellow', () => p.onSelectTheme('neobrutalism')],
      ['Theme: Obsidian', 'dark', () => p.onSelectTheme('obsidian')],
      ['Theme: Alabaster', 'light white', () => p.onSelectTheme('alabaster')],
      ['Theme: OLED', 'black dark', () => p.onSelectTheme('oled')],
      ...(p.canInstall ? ([['Install the app', 'pwa download desktop phone', p.onInstall]] as [string, string, () => void][]) : []),
    ];
    const found: Entry[] = [];
    if (!query.startsWith('>') && words.length > 0) {
      const all = playlists.flatMap((pl) => pl.videos.map((v) => ({ pl, v })));
      for (const { pl, v } of all.filter(({ pl, v }) => fits(`${v.title} ${pl.name} ${v.folder}`)).slice(0, MAX_LECTURES))
        found.push({ id: v.id, group: 'Lectures', title: v.title, note: pl.name, icon: <Play size={15} />, run: () => p.onJumpToVideo(pl.id, v.id) });
      for (const b of bookmarks.filter((b) => fits(`${b.title} ${b.note}`)).slice(0, 12))
        found.push({
          id: b.id,
          group: 'Notes',
          title: b.note || b.title,
          note: formatTime(b.timestamp),
          icon: <BookmarkIcon size={15} />,
          run: () => p.onJumpToVideo(b.playlistId, b.videoId, b.timestamp),
        });
    }
    for (const [title, more, run] of commands)
      if (fits(`${title} ${more}`)) found.push({ id: title, group: 'Commands', title, icon: <Sparkles size={15} />, run });
    return found;
    // `words` is made from `query`, and the functions of `p` do the same in every render
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, playlists, bookmarks]);

  useEffect(() => setAt(0), [query]);
  useEffect(() => {
    // with braces: new browsers return a promise here, and React would take it for the clean-up function
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [at]);

  const choose = (entry: Entry | undefined) => {
    if (!entry) return;
    p.onClose();
    entry.run();
  };

  return createPortal(
    <div className="window-back is-top" onPointerDown={(event) => event.target === event.currentTarget && p.onClose()}>
      <div className="window finder" role="dialog" aria-modal="true" aria-label="Search">
        <div className="finder-field">
          <Search size={20} />
          <input
            autoFocus
            value={query}
            placeholder="Search lectures, notes and commands"
            aria-label="Search"
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') p.onClose();
              else if (event.key === 'Enter') choose(entries[at]);
              else if (event.key === 'ArrowDown') setAt((i) => (i + 1) % Math.max(1, entries.length));
              else if (event.key === 'ArrowUp') setAt((i) => (i - 1 + entries.length) % Math.max(1, entries.length));
              else return;
              event.preventDefault();
            }}
          />
          <button type="button" className="btn is-icon is-small" onClick={p.onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>
        <div ref={list} className="finder-list" role="listbox" aria-label="Results">
          {entries.map((entry, i) => (
            <React.Fragment key={entry.id}>
              {entry.group !== entries[i - 1]?.group && <h3 aria-hidden="true">{entry.group}</h3>}
              <button type="button" role="option" aria-selected={i === at} onPointerMove={() => setAt(i)} onClick={() => choose(entry)}>
                {entry.icon}
                <span className="is-cut">{entry.title}</span>
                {entry.note && <small className="is-cut">{entry.note}</small>}
              </button>
            </React.Fragment>
          ))}
          {entries.length === 0 && <p className="empty">Nothing found.</p>}
        </div>
      </div>
    </div>,
    document.fullscreenElement ?? document.body
  );
};
