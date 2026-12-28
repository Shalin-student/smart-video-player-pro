import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Bookmark as BookmarkIcon, Play, Search, Sparkles, X } from 'lucide-react';
import { AppView, Bookmark, Playlist, ThemeMode } from '../types/player';
import { formatTime } from '../utils/format';

interface CommandPaletteProps {
  playlists: Playlist[];
  bookmarks: Bookmark[];
  onClose: () => void;
  onJumpToVideo: (playlistId: string, videoId: string, timestamp?: number) => void;
  onNavigate: (view: AppView) => void;
  onOpenImport: () => void;
  canInstallPwa?: boolean;
  onInstallPwa?: () => void;
  onSelectTheme: (theme: ThemeMode) => void;
  onSetSpeed: (rate: number) => void;
}

interface PaletteEntry {
  id: string;
  group: 'Quick Commands' | 'Lessons' | 'Visual Bookmarks';
  title: string;
  subtitle?: string;
  icon: React.ReactNode;
  run: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  playlists,
  bookmarks,
  onClose,
  onJumpToVideo,
  onNavigate,
  onOpenImport,
  canInstallPwa,
  onInstallPwa,
  onSelectTheme,
  onSetSpeed,
}) => {
  const [query, setQuery] = useState('');
  const [selectedIdx, setSelectedIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const entries = useMemo<PaletteEntry[]>(() => {
    const raw = query.trim();
    const isCommandOnly = raw.startsWith('>');
    const q = raw.replace(/^>\s*/, '').toLowerCase();
    const list: PaletteEntry[] = [];

    const allActions = [
      { label: 'Theme: Studio Obsidian', kw: 'theme dark obsidian', run: () => { onSelectTheme('obsidian'); onClose(); } },
      { label: 'Theme: Swiss Alabaster (Light)', kw: 'theme light alabaster white', run: () => { onSelectTheme('alabaster'); onClose(); } },
      { label: 'Theme: Neobrutalism', kw: 'theme neo brutalism yellow', run: () => { onSelectTheme('neobrutalism'); onClose(); } },
      { label: 'Theme: Midnight OLED', kw: 'theme oled black', run: () => { onSelectTheme('oled'); onClose(); } },
      { label: 'Set Playback Speed 1.5×', kw: 'speed 1.5 fast', run: () => { onSetSpeed(1.5); onClose(); } },
      { label: 'Set Playback Speed 2.0×', kw: 'speed 2 2x fast', run: () => { onSetSpeed(2.0); onClose(); } },
      { label: 'Reset Playback Speed 1.0×', kw: 'speed 1 normal reset', run: () => { onSetSpeed(1.0); onClose(); } },
      { label: 'Import Local Folder / YouTube', kw: 'import upload folder youtube', run: () => { onClose(); onOpenImport(); } },
      ...(canInstallPwa && onInstallPwa
        ? [{ label: 'Install Desktop App (PWA)', kw: 'install pwa download desktop app offline', run: () => { onClose(); onInstallPwa(); } }]
        : []),
      { label: 'Go to My Playlists Hub', kw: 'home library playlists', run: () => { onNavigate('home'); onClose(); } },
      { label: 'See My Progress (Dashboard & Storage)', kw: 'analytics dashboard progress heatmap storage', run: () => { onNavigate('analytics'); onClose(); } },
      { label: 'Go to Video Planning Calendar', kw: 'planner planning schedule calendar', run: () => { onNavigate('planning'); onClose(); } },
      { label: 'Open Shortcuts & Guide', kw: 'docs guide help shortcuts', run: () => { onNavigate('docs'); onClose(); } },
    ];

    const matchedActions = q
      ? allActions.filter((a) => a.label.toLowerCase().includes(q) || a.kw.includes(q))
      : allActions.slice(0, 5);

    matchedActions.forEach((a, i) => {
      list.push({
        id: `act-${i}`,
        group: 'Quick Commands',
        title: a.label,
        icon: <Sparkles size={13} color="var(--accent)" />,
        run: a.run,
      });
    });

    if (!isCommandOnly) {
      let vidCount = 0;
      playlists.forEach((pl) => {
        pl.videos.forEach((v) => {
          if (vidCount < 6 && (!q || v.title.toLowerCase().includes(q) || (v.folder ?? '').toLowerCase().includes(q))) {
            vidCount++;
            list.push({
              id: `vid-${v.id}`,
              group: 'Lessons',
              title: v.title,
              subtitle: `${pl.name}`,
              icon: <Play size={13} color="var(--accent)" />,
              run: () => {
                onJumpToVideo(pl.id, v.id);
                onClose();
              },
            });
          }
        });
      });

      bookmarks
        .filter((b) => !q || b.title.toLowerCase().includes(q) || b.note.toLowerCase().includes(q))
        .slice(0, 5)
        .forEach((bm) => {
          list.push({
            id: `bm-${bm.id}`,
            group: 'Visual Bookmarks',
            title: `${bm.title} @ ${formatTime(bm.timestamp)}`,
            subtitle: bm.note || undefined,
            icon: <BookmarkIcon size={13} color="var(--warning)" />,
            run: () => {
              onJumpToVideo(bm.playlistId, bm.videoId, bm.timestamp);
              onClose();
            },
          });
        });
    }

    return list;
  }, [
    query,
    playlists,
    bookmarks,
    onClose,
    onJumpToVideo,
    onNavigate,
    onOpenImport,
    canInstallPwa,
    onInstallPwa,
    onSelectTheme,
    onSetSpeed,
  ]);

  useEffect(() => {
    setSelectedIdx(0);
  }, [query]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIdx((i) => (entries.length > 0 ? (i + 1) % entries.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIdx((i) => (entries.length > 0 ? (i - 1 + entries.length) % entries.length : 0));
      } else if (e.key === 'Enter' && entries[selectedIdx]) {
        e.preventDefault();
        entries[selectedIdx].run();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [entries, selectedIdx, onClose]);

  const grouped = useMemo(() => {
    const map = new Map<string, { entry: PaletteEntry; flatIdx: number }[]>();
    entries.forEach((entry, flatIdx) => {
      const arr = map.get(entry.group) ?? [];
      arr.push({ entry, flatIdx });
      map.set(entry.group, arr);
    });
    return Array.from(map.entries());
  }, [entries]);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card"
        style={{ maxWidth: 620, padding: 0, overflow: 'hidden' }}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Global Command Palette"
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '14px 16px', borderBottom: '1px solid var(--border-subtle)' }}>
          <Search size={17} color="var(--accent)" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search videos, bookmarks — or type '> theme', '> speed', '> progress'..."
            style={{ flex: 1, border: 'none', background: 'transparent', fontSize: 14.5, outline: 'none', color: 'var(--text-bright)' }}
          />
          <button className="icon-btn" style={{ height: 28, minWidth: 28 }} onClick={onClose}>
            <X size={14} />
          </button>
        </div>

        <div style={{ maxHeight: 440, overflowY: 'auto', padding: 12, display: 'flex', flexDirection: 'column', gap: 14 }}>
          {grouped.length === 0 ? (
            <div style={{ textAlign: 'center', padding: 26, color: 'var(--text-muted)', fontSize: 13 }}>
              No matching commands, lessons, bookmarks, or transcript cues.
            </div>
          ) : (
            grouped.map(([groupName, rows]) => (
              <div key={groupName}>
                <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: 6 }}>
                  {groupName} ({rows.length})
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                  {rows.map(({ entry, flatIdx }) => {
                    const isSelected = flatIdx === selectedIdx;
                    return (
                      <button
                        key={entry.id}
                        onMouseEnter={() => setSelectedIdx(flatIdx)}
                        onClick={entry.run}
                        className={`video-list-item ${isSelected ? 'active' : ''}`}
                        style={{ width: '100%', alignItems: 'center', padding: '8px 10px' }}
                      >
                        {entry.icon}
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-bright)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {entry.title}
                          </div>
                          {entry.subtitle && (
                            <div style={{ fontSize: 11.5, color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {entry.subtitle}
                            </div>
                          )}
                        </div>
                        {isSelected && <span className="kbd">↵</span>}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 14px', borderTop: '1px solid var(--border-subtle)', fontSize: 11, color: 'var(--text-muted)' }}>
          <span>↑ ↓ navigate · ↵ select · Esc close</span>
          <span>Tip: prefix with &gt; for commands only</span>
        </div>
      </div>
    </div>
  );
};
