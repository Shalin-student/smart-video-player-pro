import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Captions, CheckCircle2, Circle, GripVertical, Home, PanelLeftClose, PanelLeftOpen, Play, Plus, Trash2, Youtube } from 'lucide-react';
import '../styles/sidebar.css';
import { ownTouch } from '../app/ownTouch';
import { chaptersOf } from '../app/lectures';
import { Playlist, VideoItem } from '../types/player';
import { formatTime, getVideoDisplayMeta } from '../utils/format';
import { Select } from './Select';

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
  onBulkLoadSubtitleFolder: () => void;
  onDropFiles: (files: FileList) => void;
}

interface RowProps {
  video: VideoItem;
  index: number;
  active: boolean;
  missing: boolean;
  removable: boolean;
  moving: '' | 'is-moving' | 'is-target';
  onOpen: (videoId: string) => void;
  onRemove: (videoId: string, byKeyboard: boolean) => void;
  onGrab: (event: React.PointerEvent<HTMLElement>, videoId: string) => void;
  onMove: (videoId: string, by: 1 | -1) => void;
}

/** Only the lecture that changes is drawn again, not the whole list. */
const LectureRow = memo<RowProps>(({ video, index, active, missing, removable, moving, onOpen, onRemove, onGrab, onMove }) => {
  const { badge, cleanTitle } = getVideoDisplayMeta(video.title, index);
  const part = video.duration > 0 && !video.completed ? Math.min(100, (video.lastPosition / video.duration) * 100) : 0;
  const captions = video.subtitleTracks.length;
  return (
    <li className={`lecture ${active ? 'is-active' : ''} ${video.completed ? 'is-done' : ''} ${moving}`} data-lecture={video.id}>
      <button
        type="button"
        className="lecture-open"
        aria-current={active || undefined}
        title={cleanTitle}
        onClick={() => onOpen(video.id)}
        onKeyDown={(event) => {
          if (!event.altKey || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return;
          event.preventDefault();
          onMove(video.id, event.key === 'ArrowUp' ? -1 : 1);
        }}
      >
        <span className="lecture-num num">{active ? <Play size={13} fill="currentColor" /> : badge}</span>
        <span className="lecture-text">
          <span className="lecture-title">{cleanTitle}</span>
          <span className="lecture-info">
            {video.sourceType === 'youtube' && <Youtube size={13} aria-label="YouTube" />}
            {video.duration > 0 && <span className="num">{formatTime(video.duration)}</span>}
            {captions > 0 && <span className="lecture-tag">CC{captions > 1 ? ` ${captions}` : ''}</span>}
            {video.completed && <span className="lecture-done">✓ Completed</span>}
            {missing && <span className="lecture-tag is-missing">Not connected</span>}
          </span>
        </span>
      </button>
      {removable && (
        <span className="lecture-tools">
          <button type="button" aria-label={`Remove ${cleanTitle}`} onClick={(event) => onRemove(video.id, event.detail === 0)}>
            <Trash2 size={15} />
          </button>
          <span
            ref={ownTouch}
            className="lecture-grip"
            title="Drag to change the order (or Alt + arrow keys)"
            onPointerDown={(event) => onGrab(event, video.id)}
          >
            <GripVertical size={16} />
          </span>
        </span>
      )}
      {part > 0.5 && <span className="lecture-part" style={{ width: `${part}%` }} />}
    </li>
  );
});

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
  const { videos } = activePlaylist;
  const list = useRef<HTMLOListElement | null>(null);
  const [move, setMove] = useState<{ from: string; to: string | null } | null>(null);
  const active = videos.find((v) => v.id === activeVideoId);
  const done = useMemo(() => videos.filter((v) => v.completed).length, [videos]);
  const percent = videos.length > 0 ? Math.round((done / videos.length) * 100) : 0;
  const chapters = useMemo(() => chaptersOf(videos), [videos]);

  // The rows get the same functions all the time, so they are not drawn again for nothing
  const latest = useRef({ videos, onSelectVideo, onReorderVideo, onDeleteVideo });
  latest.current = { videos, onSelectVideo, onReorderVideo, onDeleteVideo };
  const open = useCallback((id: string) => latest.current.onSelectVideo(id), []);
  const remove = useCallback((id: string, byKeyboard: boolean) => latest.current.onDeleteVideo(id, byKeyboard), []);
  const moveBy = useCallback((id: string, by: 1 | -1) => {
    const all = latest.current.videos;
    const target = all[all.findIndex((v) => v.id === id) + by];
    if (target) latest.current.onReorderVideo(id, target.id);
  }, []);

  /** Works with a mouse, a finger and a pen. */
  const grab = useCallback((event: React.PointerEvent<HTMLElement>, from: string) => {
    event.preventDefault();
    let to: string | null = null;
    setMove({ from, to });
    const onPointerMove = (e: PointerEvent) => {
      const row = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-lecture]');
      const next = row?.dataset.lecture ?? null;
      const box = list.current?.getBoundingClientRect();
      if (box && e.clientY < box.top + 40) list.current?.scrollBy(0, -14);
      if (box && e.clientY > box.bottom - 40) list.current?.scrollBy(0, 14);
      if (next === to || next === from) return;
      to = next;
      setMove({ from, to });
    };
    const end = (e: PointerEvent) => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      setMove(null);
      if (e.type === 'pointerup' && to) latest.current.onReorderVideo(from, to);
    };
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  }, []);

  // The current lecture is always in view, without moving the page
  useEffect(() => {
    const box = list.current;
    const row = box?.querySelector<HTMLElement>(`[data-lecture="${CSS.escape(activeVideoId)}"]`);
    if (!box || !row || box.scrollHeight <= box.clientHeight) return;
    const top = () => row.getBoundingClientRect().top - box.getBoundingClientRect().top;
    if (top() >= 0 && top() + row.offsetHeight <= box.clientHeight) return;
    // Rows that were never in view only have a guessed height, so the place is right after a few frames
    let frame = 0;
    const place = (left: number) => {
      box.scrollTop += top() - box.clientHeight / 4;
      if (left > 0) frame = window.requestAnimationFrame(() => place(left - 1));
    };
    place(4);
    return () => window.cancelAnimationFrame(frame);
  }, [activeVideoId, collapsed]);

  const dropZone = {
    onDragOver: (event: React.DragEvent) => event.preventDefault(),
    onDrop: (event: React.DragEvent) => {
      event.preventDefault();
      if (event.dataTransfer.files.length > 0) onDropFiles(event.dataTransfer.files);
    },
  };

  if (collapsed) {
    return (
      <aside className="lectures is-rail" aria-label="Lectures" {...dropZone}>
        <button className="btn is-icon is-small" onClick={onToggleCollapse} aria-label="Open the lecture list">
          <PanelLeftOpen size={18} />
        </button>
        <ol ref={list} className="rail-list">
          {videos.map((video, i) => {
            const { badge, cleanTitle } = getVideoDisplayMeta(video.title, i);
            return (
              <li key={video.id} data-lecture={video.id}>
                <button
                  type="button"
                  className={`num ${video.id === activeVideoId ? 'is-active' : ''} ${video.completed ? 'is-done' : ''}`}
                  title={cleanTitle}
                  aria-label={`${badge}: ${cleanTitle}`}
                  onClick={() => onSelectVideo(video.id)}
                >
                  {badge}
                </button>
              </li>
            );
          })}
        </ol>
        <span className="num rail-count">
          {done}/{videos.length}
        </span>
      </aside>
    );
  }

  return (
    <aside className="lectures" aria-label="Lectures" {...dropZone}>
      <div className="lectures-top">
        <button className="btn is-small" onClick={onGoHome}>
          <Home size={16} strokeWidth={2.5} /> Home
        </button>
        <button className="btn is-icon is-small lectures-fold" onClick={onToggleCollapse} aria-label="Fold the lecture list">
          <PanelLeftClose size={18} />
        </button>
      </div>

      <div className="lectures-head">
        {playlists.length > 1 ? (
          <Select
            small
            label="Playlist"
            value={activePlaylist.id}
            onChange={onSelectPlaylist}
            options={playlists.map((pl) => ({ value: pl.id, label: pl.name, badge: `${pl.videos.length}` }))}
          />
        ) : (
          <h2 className="is-cut" title={activePlaylist.name}>
            {activePlaylist.name}
          </h2>
        )}
        <div className={`lectures-progress ${done > 0 ? 'has-done' : ''}`}>
          <span className="meter" role="progressbar" aria-label="Finished lectures" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
            <span style={{ width: `${percent}%` }} />
          </span>
          <span className="num">
            {done}/{videos.length} done
          </span>
        </div>
      </div>

      <ol ref={list} className="lectures-list">
        {videos.map((video, i) => {
          const chapter = chapters.get(video.id);
          return (
            <React.Fragment key={video.id}>
              {chapter && (
                <li className="lectures-chapter" title={chapter.name}>
                  <b className="is-cut">{chapter.name}</b>
                  <span className="num" aria-label={`${chapter.done} of ${chapter.all} finished`}>
                    {chapter.done}/{chapter.all}
                  </span>
                </li>
              )}
              <LectureRow
                video={video}
                index={i}
                active={video.id === activeVideoId}
                missing={mediaCheckDone && video.sourceType === 'local' && Boolean(video.isEphemeral)}
                removable={videos.length > 1}
                moving={move?.from === video.id ? 'is-moving' : move?.to === video.id ? 'is-target' : ''}
                onOpen={open}
                onRemove={remove}
                onGrab={grab}
                onMove={moveBy}
              />
            </React.Fragment>
          );
        })}
        {videos.length === 0 && <li className="lectures-empty">No lectures in this playlist yet.</li>}
      </ol>

      <div className="lectures-foot">
        {active && (
          <button
            type="button"
            className={`btn is-small ${active.completed ? 'is-mint' : ''}`}
            aria-pressed={active.completed}
            onClick={() => onToggleComplete(active.id)}
          >
            {active.completed ? <CheckCircle2 size={16} /> : <Circle size={16} />} {active.completed ? 'Done' : 'Mark done'}
          </button>
        )}
        <span className="lectures-space" />
        <button
          type="button"
          className="btn is-small"
          data-testid="sidebar-bulk-cc-btn"
          title="Captions (.srt / .vtt) for all lectures"
          onClick={onBulkLoadSubtitleFolder}
        >
          <Captions size={16} /> CC
        </button>
        <button type="button" className="btn is-small is-yellow" title="Add videos, captions or links" onClick={onOpenImportModal}>
          <Plus size={16} /> Add
        </button>
      </div>
    </aside>
  );
};
