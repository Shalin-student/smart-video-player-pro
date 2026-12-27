import React, { useMemo, useState } from 'react';
import {
  Captions,
  Check,
  CheckCircle2,
  Circle,
  Home,
  PanelLeftClose,
  PanelLeftOpen,
  Play,
  Plus,
  Trash2,
  Youtube,
} from 'lucide-react';
import { Playlist } from '../types/player';
import { formatTime, getVideoDisplayMeta } from '../utils/format';
import { ProSelect } from './ProSelect';

interface PlaylistSidebarProps {
  playlists: Playlist[];
  activePlaylist: Playlist;
  activeVideoId: string;
  collapsed: boolean;
  mediaCheckDone: boolean;
  onGoHome: () => void;
  onToggleCollapse: () => void;
  onSelectPlaylist: (playlistId: string) => void;
  onSelectVideo: (videoId: string) => void;
  onReorderVideo: (fromVideoId: string, toVideoId: string) => void;
  onToggleComplete: (videoId: string) => void;
  onDeleteVideo: (videoId: string, byKeyboard: boolean) => void;
  onOpenImportModal: () => void;
  onBulkLoadSubtitleFolder?: () => void;
  onDropFiles: (files: FileList) => void;
}

export const PlaylistSidebar: React.FC<PlaylistSidebarProps> = ({
  playlists,
  activePlaylist,
  activeVideoId,
  collapsed,
  mediaCheckDone,
  onGoHome,
  onToggleCollapse,
  onSelectPlaylist,
  onSelectVideo,
  onReorderVideo,
  onToggleComplete,
  onDeleteVideo,
  onOpenImportModal,
  onBulkLoadSubtitleFolder,
  onDropFiles,
}) => {
  const [draggingVideoId, setDraggingVideoId] = useState<string | null>(null);
  const [dropTargetVideoId, setDropTargetVideoId] = useState<string | null>(null);

  const activeVideo = activePlaylist.videos.find((v) => v.id === activeVideoId) ?? activePlaylist.videos[0];
  const activeVideoIndex = Math.max(
    0,
    activePlaylist.videos.findIndex((v) => v.id === activeVideo?.id)
  );
  const activeVideoMeta = activeVideo
    ? getVideoDisplayMeta(activeVideo.title, activeVideoIndex)
    : null;

  const stats = useMemo(() => {
    const total = activePlaylist.videos.length;
    const completed = activePlaylist.videos.filter((v) => v.completed).length;
    return { total, completed, pct: total > 0 ? Math.round((completed / total) * 100) : 0 };
  }, [activePlaylist.videos]);

  // Flat, unified video list with smart deduplicated number badges
  const visibleVideos = useMemo(
    () =>
      activePlaylist.videos.map((video, originalIndex) => ({
        video,
        originalIndex,
        meta: getVideoDisplayMeta(video.title, originalIndex),
      })),
    [activePlaylist.videos]
  );

  // COLLAPSED MINI-RAIL MODE: Toggle button at top + ONLY video numbers below (never completely hidden!)
  if (collapsed) {
    return (
      <aside
        className="sp-player-sidebar is-collapsed"
        aria-label="Collapsed Playlist Rail"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          if (e.dataTransfer.files?.length) onDropFiles(e.dataTransfer.files);
        }}
      >
        <div className="sp-sidebar-mini-top">
          <button
            className="cgpt-sidebar-btn open-mode"
            onClick={onToggleCollapse}
            aria-label="Open playlist sidebar"
            title="Expand sidebar"
          >
            <PanelLeftOpen size={18} strokeWidth={2.2} />
            <span className="cgpt-tooltip">Open sidebar</span>
          </button>
        </div>

        <div className="sp-sidebar-mini-list" role="list" aria-label="Video numbers">
          {visibleVideos.map(({ video: item, meta }) => {
            const isActive = item.id === activeVideoId;
            return (
              <button
                key={item.id}
                type="button"
                role="listitem"
                className={`sp-mini-num-btn ${isActive ? 'active' : ''} ${item.completed ? 'done' : ''}`}
                onClick={() => onSelectVideo(item.id)}
                title={`${meta.badge} — ${meta.cleanTitle}${item.completed ? ' (Completed)' : ''}`}
                aria-label={`Play video ${meta.badge}: ${meta.cleanTitle}`}
              >
                <span className="sp-mini-num-text">{meta.badge}</span>
                {item.completed && (
                  <span className="sp-mini-num-check" aria-hidden="true">
                    <Check size={9} strokeWidth={3.2} />
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="sp-sidebar-mini-foot" title={`${stats.completed} of ${stats.total} completed (${stats.pct}%)`}>
          <span className="sp-mini-foot-done">{stats.completed}/{stats.total}</span>
        </div>
      </aside>
    );
  }

  return (
    <aside
      className="sp-player-sidebar"
      onDragOver={(e) => {
        e.preventDefault();
      }}
      onDrop={(e) => {
        e.preventDefault();
        if (e.dataTransfer.files?.length) onDropFiles(e.dataTransfer.files);
      }}
    >
      {/* Clean Top Bar: HOME + Collapse-to-Numbers-Rail Toggle */}
      <div className="sp-sidebar-top">
        <button className="sp-home-btn" onClick={onGoHome} title="Back to Playlist Hub">
          <Home size={15} strokeWidth={2.5} />
          <span>HOME</span>
        </button>

        <button
          className="cgpt-sidebar-btn"
          onClick={onToggleCollapse}
          aria-label="Collapse sidebar to video numbers"
        >
          <PanelLeftClose size={18} strokeWidth={2.1} />
          <span className="cgpt-tooltip">Compact sidebar</span>
        </button>
      </div>

      {/* Playlist Switcher (ProSelect) & Total / Completed Stats */}
      <div
        style={{
          padding: '10px 12px',
          borderBottom: '1px solid var(--border-subtle)',
          display: 'flex',
          flexDirection: 'column',
          gap: 7,
        }}
      >
        {playlists.length > 1 ? (
          <ProSelect
            size="sm"
            value={activePlaylist.id}
            onChange={onSelectPlaylist}
            ariaLabel="Switch active playlist"
            options={playlists.map((pl) => ({
              value: pl.id,
              label: pl.name,
              badge: `${pl.videos.length}`,
            }))}
          />
        ) : (
          <div
            style={{
              fontSize: 13,
              fontWeight: 800,
              color: 'var(--text-bright)',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
            title={activePlaylist.name}
          >
            {activePlaylist.name}
          </div>
        )}
        <div className="sp-sidebar-stats-bar">
          <span className="sp-sidebar-stat-pill">
            {stats.total} {stats.total === 1 ? 'Video' : 'Videos'}
          </span>
          <span className="sp-sidebar-stat-pill done">
            {stats.completed}/{stats.total} Done ({stats.pct}%)
          </span>
        </div>
      </div>

      {/* Flat Continuous Video List (Single Clean Deduplicated Number Badge per Track!) */}
      <div className="sp-sidebar-list">
        {visibleVideos.length === 0 ? (
          <div style={{ textAlign: 'center', padding: 24, fontSize: 12.5, color: 'var(--text-muted)' }}>
            No videos in this playlist yet.
          </div>
        ) : (
          visibleVideos.map(({ video: item, meta }) => {
            const isActive = item.id === activeVideoId;
            return (
              <div
                key={item.id}
                draggable
                onDragStart={(e) => {
                  setDraggingVideoId(item.id);
                  e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer.setData('text/plain', item.id);
                }}
                onDragOver={(e) => {
                  if (draggingVideoId && draggingVideoId !== item.id) {
                    e.preventDefault();
                    setDropTargetVideoId(item.id);
                  }
                }}
                onDragLeave={() => {
                  if (dropTargetVideoId === item.id) setDropTargetVideoId(null);
                }}
                onDrop={(e) => {
                  if (draggingVideoId && draggingVideoId !== item.id) {
                    e.preventDefault();
                    e.stopPropagation();
                    onReorderVideo(draggingVideoId, item.id);
                  }
                  setDraggingVideoId(null);
                  setDropTargetVideoId(null);
                }}
                onDragEnd={() => {
                  setDraggingVideoId(null);
                  setDropTargetVideoId(null);
                }}
                className={`sp-track-row ${isActive ? 'active' : ''} ${item.completed ? 'done' : ''} ${
                  dropTargetVideoId === item.id ? 'drag-target' : ''
                }`}
                onClick={() => onSelectVideo(item.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectVideo(item.id);
                  }
                }}
                title="Click to play · Drag to reorder"
              >
                {isActive && (
                  <span className="sp-track-playing-dot" aria-hidden="true">
                    <Play size={12} fill="currentColor" />
                  </span>
                )}

                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="sp-track-title">
                    <span className="sp-track-num-badge">{meta.badge}</span>
                    <span>{meta.cleanTitle}</span>
                  </div>
                  <div className="sp-track-meta">
                    {item.sourceType === 'youtube' && <Youtube size={11} />}
                    <span>{item.duration > 0 ? formatTime(item.duration) : 'Stream'}</span>
                    {item.subtitleTracks.length > 0 && (
                      <span
                        className="sp-cc-tag"
                        title={`${item.subtitleTracks.length} caption ${item.subtitleTracks.length === 1 ? 'track' : 'tracks'}: ${item.subtitleTracks.map((t) => t.label).join(', ')}`}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 2,
                          padding: '1px 5px',
                          borderRadius: 4,
                          fontSize: 9.5,
                          fontWeight: 800,
                          background: isActive ? '#ffe033' : 'rgba(68, 82, 255, 0.14)',
                          color: isActive ? '#000000' : 'var(--accent-ink)',
                          border: isActive ? '1px solid #000000' : '1px solid rgba(68, 82, 255, 0.38)',
                        }}
                      >
                        CC{item.subtitleTracks.length > 1 ? `·${item.subtitleTracks.length}` : ''}
                      </span>
                    )}
                    {item.completed && <span className="sp-done-tag">✓ COMPLETED</span>}
                    {mediaCheckDone && item.sourceType === 'local' && item.isEphemeral && (
                      <span className="s2-missing-tag">⚠ NOT CONNECTED</span>
                    )}
                  </div>
                </div>

                {activePlaylist.videos.length > 1 && (
                  <button
                    className="sp-track-act-btn danger"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteVideo(item.id, e.detail === 0);
                    }}
                    onKeyDown={(e) => {
                      // Otherwise the row opens the lecture instead
                      if (e.key === 'Enter' || e.key === ' ') e.stopPropagation();
                    }}
                    title="Remove video"
                    aria-label={`Remove ${meta.cleanTitle}`}
                  >
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Upgraded Bottom NOW PLAYING Bar with Interactive Status Symbol Button + Total/Completed Awareness */}
      <div className="sp-now-playing">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, marginBottom: 6 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span className="sp-np-label">NOW PLAYING</span>
            {activeVideo && (
              <button
                type="button"
                className={`sp-np-status-btn tactile-press ${activeVideo.completed ? 'is-done' : ''}`}
                onClick={() => onToggleComplete(activeVideo.id)}
                title={activeVideo.completed ? 'Completed — click to mark unwatched' : 'Click to mark current lesson completed'}
                aria-label={activeVideo.completed ? 'Mark lesson incomplete' : 'Mark lesson completed'}
              >
                {activeVideo.completed ? <CheckCircle2 size={12} /> : <Circle size={12} />}
                <span>{activeVideo.completed ? 'DONE' : 'MARK DONE'}</span>
              </button>
            )}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            {onBulkLoadSubtitleFolder && (
              <button
                type="button"
                className="sp-np-add"
                onClick={onBulkLoadSubtitleFolder}
                data-testid="sidebar-bulk-cc-btn"
                title="Bulk load .SRT / .VTT folder for all videos in this playlist"
              >
                <Captions size={12} /> CC
              </button>
            )}
            <button className="sp-np-add" onClick={onOpenImportModal} title="Add videos, bulk .SRT/.VTT captions, or external link">
              <Plus size={12} /> ADD
            </button>
          </div>
        </div>

        <div className="sp-np-title" title={activeVideo?.title ?? ''}>
          {activeVideoMeta ? `${activeVideoMeta.badge} · ${activeVideoMeta.cleanTitle}` : 'No video selected'}
        </div>

        <div className="sp-np-progress-meta">
          <span className="sp-np-meta-chip done">
            <CheckCircle2 size={11} /> Completed: <strong>{stats.completed}</strong>
          </span>
          <span className="sp-np-meta-chip">
            Total: <strong>{stats.total}</strong>
          </span>
          <span className="sp-np-meta-pct">{stats.pct}%</span>
        </div>

        <div className="mini-progress" style={{ height: 6, marginTop: 6 }}>
          <div className={`mini-progress-fill ${stats.pct === 100 ? 'done' : ''}`} style={{ width: `${stats.pct}%` }} />
        </div>
      </div>
    </aside>
  );
};
