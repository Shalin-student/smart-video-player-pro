import React, { memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Bookmark as BookmarkIcon,
  CheckCircle2,
  FolderKey,
  FolderOpen,
  GripHorizontal,
  Maximize,
  Maximize2,
  Minimize2,
  Minus,
  RotateCcw,
  RotateCw,
  Scissors,
  Trophy,
  Upload,
  X,
} from 'lucide-react';
import { ownTouch } from '../app/ownTouch';
import { PartySignIcon } from '../components/rank/PartySignIcon';
import type { Party } from '../game/parties';
import { supportsFileSystemAccess } from '../lib/fsHandles';
import type { YTPlayerInstance } from '../lib/youtubeBridge';
import { VideoItem } from '../types/player';
import { isApp } from '../phone/bridge';
import { formatTime } from '../utils/format';
import { PlaybackClock, useClock } from './clock';
import { PauseIcon, PlayIcon } from './icons';
import { useFlash } from './useFlash';
import { SpeedController } from './speed/SpeedController';
import { formatSpeed, useSpeed } from './speed/useSpeed';
import { youTubeQuality } from './YouTubeScreen';

/* ---------- Time ---------- */

export const TimeLabel: React.FC<{ clock: PlaybackClock; asleep: boolean }> = memo(({ clock, asleep }) => {
  const now = useClock(clock, (c) => formatTime(c.time), asleep);
  const total = useClock(clock, (c) => formatTime(c.duration));
  return (
    <span className="time num">
      {now} <span>/ {total}</span>
    </span>
  );
});

/* ---------- Repeat a part (A-B) ---------- */

export const LoopBar: React.FC<{
  a: number | null;
  b: number | null;
  recording: boolean;
  onA: () => void;
  onB: () => void;
  onClip: (() => void) | null;
  onClose: () => void;
}> = ({ a, b, recording, onA, onB, onClip, onClose }) => (
  <div className="loop-bar" data-own-scroll role="group" aria-label="Repeat a part">
    <button type="button" onClick={onA} className={a !== null ? 'is-set' : ''} title="Start of the part ([)">
      A <span>{a === null ? 'set start' : formatTime(a)}</span>
    </button>
    <button type="button" onClick={onB} className={b !== null ? 'is-set' : ''} title="End of the part (])">
      B <span>{b === null ? 'set end' : formatTime(b)}</span>
    </button>
    {onClip && (
      <button type="button" onClick={onClip} disabled={recording} aria-label="Save clip" title="Save this part as a video file">
        <Scissors size={14} /> <span className="loop-bar-words">{recording ? 'Recording…' : 'Save clip'}</span>
      </button>
    )}
    <button type="button" onClick={onClose} aria-label="Stop repeating" title="Stop repeating (\\)">
      <X size={15} />
    </button>
  </div>
);

/* ---------- Mini player ---------- */

interface MiniBarProps {
  title: string;
  playing: boolean;
  size: 'compact' | 'medium';
  onTogglePlay: () => void;
  onToggleSize: () => void;
  onExpand: () => void;
  onClose: () => void;
  onDragStart: (event: React.PointerEvent<HTMLDivElement>) => void;
  onDragReset: () => void;
}

export const MiniPlayerBar: React.FC<MiniBarProps> = (p) => (
  <div
    ref={ownTouch}
    className="mini-bar"
    title="Drag to move, double-click to put it back"
    onPointerDown={(event) => !(event.target as HTMLElement).closest('button') && p.onDragStart(event)}
    onDoubleClick={(event) => !(event.target as HTMLElement).closest('button') && p.onDragReset()}
  >
    <GripHorizontal size={14} className="mini-grip" />
    <span className="mini-title is-cut">{p.title}</span>
    <button onClick={p.onTogglePlay} aria-label={p.playing ? 'Pause' : 'Play'}>
      {p.playing ? <PauseIcon size={17} /> : <PlayIcon size={17} />}
    </button>
    <button className="mini-size" onClick={p.onToggleSize} aria-label={p.size === 'compact' ? 'Larger mini player' : 'Smaller mini player'}>
      {p.size === 'compact' ? <Maximize2 size={15} /> : <Minimize2 size={15} />}
    </button>
    <button onClick={p.onExpand} aria-label="Back to the full player">
      <Maximize size={15} />
    </button>
    <button onClick={p.onClose} aria-label="Pause and close the mini player">
      <X size={17} />
    </button>
  </div>
);

export const MiniScrubBar: React.FC<{ clock: PlaybackClock; onSeek: (time: number) => void }> = memo(({ clock, onSeek }) => {
  const fill = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const draw = () => {
      if (fill.current) fill.current.style.width = `${clock.duration > 0 ? (clock.time / clock.duration) * 100 : 0}%`;
    };
    draw();
    return clock.subscribe(draw);
  }, [clock]);
  return (
    <div
      className="mini-scrub"
      onClick={(event) => {
        const box = event.currentTarget.getBoundingClientRect();
        onSeek(((event.clientX - box.left) / box.width) * clock.duration);
      }}
    >
      <div ref={fill} />
    </div>
  );
});

/* ---------- Small video inside the notebook ---------- */

export type PipSize = 'minimized' | 'normal' | 'maximized';

interface NotebookPipProps {
  size: PipSize;
  playing: boolean;
  onSize: (size: PipSize) => void;
  onDragStart: (event: React.PointerEvent<HTMLElement>) => void;
  onDragReset: () => void;
  onTogglePlay: () => void;
  onSeekBy: (seconds: number) => void;
  onExpand: () => void;
  onClose: () => void;
}

export const NotebookPip: React.FC<NotebookPipProps> = (p) => {
  const button = (testId: string, label: string, icon: React.ReactNode, onClick: () => void) => (
    <button type="button" data-testid={testId} onClick={onClick} title={label} aria-label={label}>
      {icon}
    </button>
  );
  const small = p.size === 'minimized';
  const [awake, wake] = useFlash<boolean>(3200);
  const playButton = button(
    'nb-pip-play-pause',
    p.playing ? 'Pause' : 'Play',
    p.playing ? <PauseIcon size={17} /> : <PlayIcon size={17} />,
    p.onTogglePlay
  );
  return (
    <div
      ref={ownTouch}
      className={`pip ${small ? 'is-small' : ''} ${awake ? 'is-awake' : ''}`}
      data-testid="nb-corner-pip"
      onPointerDown={(event) => {
        p.onDragStart(event);
        if (event.pointerType !== 'mouse') window.setTimeout(() => wake(true), 0);
      }}
      onDoubleClick={(event) => !(event.target as HTMLElement).closest('button') && p.onDragReset()}
    >
      <div className="pip-top" data-testid="nb-pip-drag-handle">
        <GripHorizontal size={15} />
        {small && playButton}
        <span className="pip-space" />
        {small
          ? button('nb-pip-maximize', 'Show the video', <Maximize2 size={15} />, () => p.onSize('normal'))
          : button('nb-pip-minimize', 'Sound only', <Minus size={16} />, () => p.onSize('minimized'))}
        {!small &&
          button(
            'nb-pip-maximize',
            p.size === 'maximized' ? 'Smaller' : 'Larger',
            p.size === 'maximized' ? <Minimize2 size={15} /> : <Maximize2 size={15} />,
            () => p.onSize(p.size === 'maximized' ? 'normal' : 'maximized')
          )}
        {button('nb-pip-expand', 'Back to video', <ArrowUpRight size={16} />, p.onExpand)}
        {button('nb-pip-close', 'Close and pause', <X size={16} />, p.onClose)}
      </div>
      {!small && (
        <div className="pip-bottom">
          {button('nb-pip-back', 'Back 10 seconds', <RotateCcw size={15} />, () => p.onSeekBy(-10))}
          {playButton}
          {button('nb-pip-forward', 'Forward 10 seconds', <RotateCw size={15} />, () => p.onSeekBy(10))}
        </div>
      )}
    </div>
  );
};

/* ---------- Quick note (B) ---------- */

export interface QuickNoteDraft {
  time: number;
  thumbnail?: string;
}

export const QuickNoteBox: React.FC<{
  draft: QuickNoteDraft;
  onSave: (note: string) => void;
  onCancel: () => void;
}> = ({ draft, onSave, onCancel }) => {
  const [note, setNote] = useState('');
  const field = useRef<HTMLTextAreaElement | null>(null);
  // At once: nothing that is typed right after B gets lost, and a phone opens its keyboard
  useLayoutEffect(() => field.current?.focus(), []);
  return (
    <div className="note-back" data-own-scroll onClick={() => onSave(note)} role="dialog" aria-modal="true" aria-label="Quick note">
      <div className="note-card" onClick={(event) => event.stopPropagation()}>
        <div className="note-head">
          <span className="chip is-yellow">
            <BookmarkIcon size={13} /> Note at <span className="num">{formatTime(draft.time)}</span>
          </span>
          <button type="button" className="btn is-icon is-small is-flat" onClick={onCancel} aria-label="Close without saving">
            <X size={18} />
          </button>
        </div>
        <div className="note-main">
          {draft.thumbnail && <img src={draft.thumbnail} alt="Picture of this moment" />}
          <textarea
            ref={field}
            className="field"
            placeholder="Write your study note…"
            value={note}
            onChange={(event) => setNote(event.target.value)}
            onKeyDown={(event) => {
              event.stopPropagation();
              // B is still held down
              if (event.repeat && !note) event.preventDefault();
              if (event.key === 'Escape' || (event.key === 'Enter' && (event.ctrlKey || event.metaKey))) {
                event.preventDefault();
                onSave(note);
              }
            }}
          />
        </div>
        <div className="note-foot">
          <span className="note-hint">
            <span className="kbd">Ctrl+Enter</span> or <span className="kbd">Esc</span> saves and plays on
          </span>
          <button type="button" className="btn is-blue" onClick={() => onSave(note)}>
            <CheckCircle2 size={16} /> Save &amp; play
          </button>
        </div>
      </div>
    </div>
  );
};

/* ---------- Finished lecture ---------- */

const PETALS = Array.from({ length: 22 }, (_, i) => ({
  style: {
    left: `${4 + ((i * 37) % 92)}%`,
    fontSize: `${16 + ((i * 7) % 16)}px`,
    animationDelay: `${((i * 13) % 9) / 10}s`,
    animationDuration: `${1.9 + ((i * 11) % 8) / 10}s`,
    '--drift': `${((i * 29) % 120) - 60}px`,
    '--rot': `${((i * 53) % 360) - 180}deg`,
  } as React.CSSProperties,
}));

interface LectureDoneProps {
  title: string;
  /** What it gave, when it was really watched. */
  gain?: { rating?: number; xp?: number };
  /** How much of it was watched, when that was too little. */
  part?: number;
  party: Party;
}

export const LectureDone: React.FC<LectureDoneProps> = ({ title, gain, part, party }) => (
  <div className="done" role="status">
    {PETALS.map((petal, i) => {
      const sign = party.signs[i % party.signs.length];
      return (
        <span
          key={i}
          className={`done-petal ${party.rises ? 'is-rising' : ''}`}
          style={{ ...petal.style, color: party.colors[i % party.colors.length] }}
          aria-hidden="true"
        >
          <PartySignIcon sign={sign} />
        </span>
      );
    })}
    <div className="done-card" data-testid="lecture-done">
      <Trophy size={28} />
      <div>
        <small>Lecture complete</small>
        <strong>{title}</strong>
        {gain && (
          <span className="done-gain num">
            <b>+{gain.rating} rating</b> <b>+{gain.xp} XP</b>
          </span>
        )}
        {!gain && part !== undefined && <span>You saw {Math.round(part * 100)}% of it. From 80% on it gives rating.</span>}
      </div>
    </div>
  </div>
);

/* ---------- Video is not connected ---------- */

export const ConnectVideoCard: React.FC<{
  video: VideoItem;
  hasFolder: boolean;
  busy: boolean;
  onReconnect: () => void;
  onChooseFolder: () => void;
  onUnlockFile: () => void;
  onImport: () => void;
  onFiles: (files: File[]) => void;
}> = ({ video, hasFolder, busy, onReconnect, onChooseFolder, onUnlockFile, onImport, onFiles }) => {
  const files = useRef<HTMLInputElement>(null);
  const folder = useRef<HTMLInputElement>(null);
  const remembers = supportsFileSystemAccess();
  const known = remembers && (hasFolder || video.hasFileHandle);
  const onInput = (event: React.ChangeEvent<HTMLInputElement>) => {
    const chosen = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (chosen.length > 0) onFiles(chosen);
  };
  return (
    <div className="stage-card" data-testid="connect-video">
      <h2>{!known ? 'Connect this video' : isApp ? 'This video was not found' : 'Reconnect your videos'}</h2>
      <p>
        Your progress ({formatTime(video.lastPosition)}), notes and captions are safe.{' '}
        {!remembers
          ? 'This browser cannot remember your files. Choose all files of this course at once.'
          : known && isApp
            ? 'Did you delete it, or move it to another folder? If it is on a memory card, put the card in.'
            : hasFolder
              ? 'The browser needs one click to open your folder again. Plug in the drive first if the videos are on one.'
              : video.hasFileHandle
                ? 'The browser needs one click to open the file again.'
                : 'Choose the folder or file that holds this lecture.'}
      </p>
      {remembers ? (
        <div className="stage-card-actions">
          {hasFolder && (
            <button className="btn is-yellow" disabled={busy} onClick={onReconnect}>
              <FolderKey size={15} /> {busy ? 'Looking for your videos…' : 'Reconnect folder'}
            </button>
          )}
          {video.hasFileHandle && (
            <button className={`btn ${hasFolder ? '' : 'is-yellow'}`} onClick={onUnlockFile}>
              <FolderKey size={15} /> Reconnect file
            </button>
          )}
          <button className={`btn ${known ? '' : 'is-yellow'}`} disabled={busy} onClick={onChooseFolder}>
            <FolderOpen size={15} /> Choose folder…
          </button>
          <button className="btn" onClick={onImport}>
            <Upload size={15} /> Choose files…
          </button>
        </div>
      ) : (
        <div className="stage-card-actions">
          <button className="btn is-yellow" onClick={() => files.current?.click()}>
            <Upload size={15} /> Choose files…
          </button>
          {/* Phones have no window for folders */}
          <button className="btn only-mouse" onClick={() => folder.current?.click()}>
            <FolderOpen size={15} /> Choose folder…
          </button>
          <input ref={files} type="file" multiple hidden accept="video/*,.mp4,.webm,.mkv,.mov,.ogv,.srt,.vtt" onChange={onInput} />
          <input ref={folder} type="file" multiple hidden webkitdirectory="" onChange={onInput} />
        </div>
      )}
    </div>
  );
};

/* ---------- Stats (D) ---------- */

export const StatsHud: React.FC<{
  clock: PlaybackClock;
  speed: SpeedController;
  video: React.RefObject<HTMLVideoElement | null>;
  /** Null when the lecture is not from YouTube. */
  youTube: React.RefObject<YTPlayerInstance | null> | null;
  source: string;
  boost: number;
  onClose: () => void;
}> = ({ clock, speed, video, youTube, source, boost, onClose }) => {
  const time = useClock(clock, (c) => formatTime(c.time, true));
  const rate = useSpeed(speed, (s) => `${formatSpeed(s.heldAt ?? s.rate)} (${s.heldAt === null ? s.mode : 'held by the browser'})`);
  const [picture, setPicture] = useState({ size: '-', dropped: 0, total: 0, buffered: 0 });
  useEffect(() => {
    const read = () => {
      const el = video.current;
      const quality = el?.getVideoPlaybackQuality?.();
      const player = youTube?.current;
      setPicture({
        size: youTube
          ? youTubeQuality(player?.getPlaybackQuality?.(), player?.getAvailableQualityLevels?.())
          : el?.videoWidth
            ? `${el.videoWidth}×${el.videoHeight}`
            : '-',
        dropped: quality?.droppedVideoFrames ?? 0,
        total: quality?.totalVideoFrames ?? 0,
        buffered: clock.duration > 0 ? Math.round((clock.buffered / clock.duration) * 100) : 0,
      });
    };
    read();
    const timer = window.setInterval(read, 1000);
    return () => window.clearInterval(timer);
  }, [video, youTube, clock]);
  const rows: [string, string][] = [
    ['Source', source],
    [youTube ? 'Quality' : 'Size', picture.size],
    ['Time', time],
    ['Speed', rate],
    ['Volume boost', `${boost}%`],
    ['Buffered', `${picture.buffered}%`],
    ...(youTube ? [] : [['Dropped frames', `${picture.dropped} / ${picture.total}`] as [string, string]]),
  ];
  return (
    <div className="video-stats" data-own-scroll>
      <div className="video-stats-head">
        <span>Stats</span>
        <button type="button" onClick={onClose} aria-label="Close stats">
          <X size={14} />
        </button>
      </div>
      <dl className="num">
        {rows.map(([name, value]) => (
          <React.Fragment key={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
          </React.Fragment>
        ))}
      </dl>
    </div>
  );
};
