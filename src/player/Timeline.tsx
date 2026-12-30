import React, { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { extractAudioWaveformPeaks } from '../lib/waveform';
import { Bookmark, VideoItem } from '../types/player';
import { formatTime } from '../utils/format';
import { PlaybackClock, useClock } from './clock';

interface TimelineProps {
  clock: PlaybackClock;
  video: VideoItem;
  bookmarks: Bookmark[];
  abRange: { a: number | null; b: number | null };
  showPreview: boolean;
  /** The controls are hidden, so nothing has to move. */
  asleep: boolean;
  onSeek: (time: number) => void;
  onSeekBy: (seconds: number) => void;
}

const percent = (part: number, whole: number) => (whole > 0 ? Math.max(0, Math.min(100, (part / whole) * 100)) : 0);

const Bars: React.FC<{ peaks: number[] | null; heat: number[] | undefined }> = memo(({ peaks, heat }) => {
  const hot = heat?.some((value) => value >= 2) ? heat : null;
  if (!peaks && !hot) return null;
  const bars = peaks ?? hot!;
  return (
    <>
      {bars.map((bar, i) => {
        const heatHere = hot?.[Math.min(hot.length - 1, Math.floor((i / bars.length) * hot.length))] ?? 0;
        const height = peaks ? Math.max(14, Math.round(bar * 100)) : heatHere >= 2 ? Math.min(100, heatHere * 18) : 0;
        return <span key={i} className={heatHere >= 2 ? 'is-hot' : undefined} style={{ height: `${height}%` }} />;
      })}
    </>
  );
});

/** Seek bar. While the video runs, only a style on this element changes: React does not render it again. */
export const Timeline: React.FC<TimelineProps> = memo(({ clock, video, bookmarks, abRange, showPreview, asleep, onSeek, onSeekBy }) => {
  const bar = useRef<HTMLDivElement | null>(null);
  const preview = useRef<HTMLVideoElement | null>(null);
  const picture = useRef<HTMLCanvasElement | null>(null);
  const [hover, setHover] = useState<{ x: number; time: number } | null>(null);
  const [scrubbing, setScrubbing] = useState(false);
  const scrub = useRef({ on: false, time: 0, sentAt: 0, timer: 0 });
  const duration = useClock(clock, (c) => c.duration);
  const second = useClock(clock, (c) => Math.floor(c.time), asleep);

  useLayoutEffect(() => {
    if (asleep) return;
    const draw = () => {
      const el = bar.current;
      if (!el) return;
      const time = scrub.current.on ? scrub.current.time : clock.time;
      el.style.setProperty('--played', `${percent(time, clock.duration)}%`);
      el.style.setProperty('--buffered', `${percent(clock.buffered, clock.duration)}%`);
    };
    draw();
    return clock.subscribe(draw);
  }, [clock, asleep]);

  const canRead = video.sourceType === 'local' && Boolean(video.src);
  const [peaks, setPeaks] = useState<number[] | null>(null);
  useEffect(() => {
    setPeaks(null);
    if (!canRead) return;
    const stop = new AbortController();
    void extractAudioWaveformPeaks(video.id, video.src, { durationSec: video.duration, signal: stop.signal }).then(
      (found) => !stop.signal.aborted && found && setPeaks(found)
    );
    return () => stop.abort();
  }, [canRead, video.id, video.src, video.duration]);

  const timeAt = (clientX: number) => {
    const box = bar.current!.getBoundingClientRect();
    return Math.max(0, Math.min(1, (clientX - box.left) / box.width)) * duration;
  };
  const point = (clientX: number): number => {
    const time = timeAt(clientX);
    const box = bar.current!.getBoundingClientRect();
    setHover({ x: Math.max(92, Math.min(box.width - 92, clientX - box.left)), time });
    const small = preview.current;
    if (small && small.readyState >= 1 && !small.seeking && Math.abs(small.currentTime - time) > 0.35) small.currentTime = time;
    return time;
  };
  /** A disk cannot follow every pixel of a drag: jump at most 8 times per second, and always to the last place. */
  const dragTo = (time: number, last: boolean) => {
    const now = performance.now();
    scrub.current.time = time;
    bar.current?.style.setProperty('--played', `${percent(time, duration)}%`);
    window.clearTimeout(scrub.current.timer);
    if (last || now - scrub.current.sentAt > 120) {
      scrub.current.sentAt = now;
      onSeek(time);
    } else {
      scrub.current.timer = window.setTimeout(() => scrub.current.on && onSeek(scrub.current.time), 120);
    }
  };
  const endDrag = (event: React.PointerEvent) => {
    if (!scrub.current.on) return;
    dragTo(timeAt(event.clientX), true);
    scrub.current.on = false;
    setScrubbing(false);
    if (event.pointerType !== 'mouse') setHover(null);
  };

  const marks = useMemo(() => [...bookmarks].sort((a, b) => a.timestamp - b.timestamp), [bookmarks]);
  const chapter = hover ? video.chapters.find((c) => hover.time >= c.start && hover.time < c.end)?.title : undefined;

  return (
    <div
      ref={bar}
      role="slider"
      tabIndex={0}
      aria-label="Seek timeline"
      aria-valuemin={0}
      aria-valuemax={Math.round(duration)}
      aria-valuenow={second}
      aria-valuetext={`${formatTime(second)} of ${formatTime(duration)}`}
      className={`timeline ${scrubbing ? 'is-scrubbing' : ''}`}
      onPointerDown={(event) => {
        if (duration <= 0 || (event.target as HTMLElement).closest('.timeline-mark')) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        scrub.current.on = true;
        setScrubbing(true);
        dragTo(point(event.clientX), false);
      }}
      onPointerMove={(event) => {
        if (duration <= 0) return;
        const time = point(event.clientX);
        if (scrub.current.on) dragTo(time, false);
      }}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onPointerLeave={() => !scrub.current.on && setHover(null)}
      onKeyDown={(event) => {
        const jump: Record<string, () => void> = {
          ArrowRight: () => onSeekBy(5),
          ArrowLeft: () => onSeekBy(-5),
          Home: () => onSeek(0),
          End: () => onSeek(duration),
        };
        if (!jump[event.key]) return;
        event.preventDefault();
        event.stopPropagation();
        jump[event.key]();
      }}
    >
      {hover && (
        <div className="timeline-peek" style={{ left: hover.x }}>
          {showPreview && canRead && <canvas ref={picture} width={168} height={94} />}
          <div className="num">
            {formatTime(hover.time)}
            {chapter ? ` · ${chapter}` : ''}
          </div>
        </div>
      )}
      <div className="timeline-waveform" aria-hidden="true">
        <Bars peaks={peaks} heat={video.heatmapBuckets} />
      </div>
      {peaks && (
        <div className="timeline-waveform is-played" aria-hidden="true">
          <Bars peaks={peaks} heat={undefined} />
        </div>
      )}
      <div className="timeline-track">
        <div className="timeline-buffered" />
        <div className="timeline-played" />
        {abRange.a !== null && duration > 0 && (
          <div
            className="timeline-ab"
            style={{
              left: `${percent(abRange.a, duration)}%`,
              width: `${Math.max(1, percent((abRange.b ?? second) - abRange.a, duration))}%`,
            }}
          />
        )}
        {duration > 0 &&
          video.chapters.slice(1).map((c) => <div key={c.id} className="timeline-chapter" style={{ left: `${percent(c.start, duration)}%` }} />)}
        {duration > 0 &&
          marks.map((mark) => (
            <button
              key={mark.id}
              type="button"
              tabIndex={-1}
              className="timeline-mark"
              title={`${formatTime(mark.timestamp)} — ${mark.title}`}
              aria-label={`Go to note at ${formatTime(mark.timestamp)}`}
              style={{ left: `${percent(mark.timestamp, duration)}%` }}
              onClick={(event) => {
                event.stopPropagation();
                onSeek(mark.timestamp);
              }}
            />
          ))}
        <div className="timeline-thumb" />
      </div>
      {showPreview && canRead && hover && (
        <video
          ref={preview}
          src={video.src}
          muted
          playsInline
          preload="metadata"
          style={{ display: 'none' }}
          onLoadedMetadata={(event) => (event.currentTarget.currentTime = hover.time)}
          onSeeked={(event) => picture.current?.getContext('2d')?.drawImage(event.currentTarget, 0, 0, picture.current.width, picture.current.height)}
        />
      )}
    </div>
  );
});
