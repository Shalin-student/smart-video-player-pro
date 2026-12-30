import { MutableRefObject, RefCallback, RefObject, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { isSomebodyThere } from '../game/honest';
import { VideoItem } from '../types/player';
import { PlaybackClock } from './clock';
import { Media, plainEmbedMedia, videoMedia } from './media';
import { originals } from './speed/originals';
import { SpeedController } from './speed/SpeedController';
import { SpeedWatch } from './speed/SpeedWatch';
import { connectVideo } from './speed/targets';
import { useYouTubePlayer } from './useYouTubePlayer';
import { WatchProgress, WatchRecorder } from './WatchRecorder';

/** What the next lecture should do as soon as it is loaded. */
export interface StartRequest {
  videoId: string;
  /** Null: go on where the student stopped. */
  at: number | null;
  play: boolean;
}

export interface LoopRange {
  a: number | null;
  b: number | null;
}

interface PlaybackOptions {
  video: VideoItem | null;
  clock: PlaybackClock;
  speed: SpeedController;
  start: MutableRefObject<StartRequest | null>;
  volume: number;
  muted: boolean;
  range: LoopRange;
  skipIntro: number;
  skipOutro: number;
  onProgress: (progress: WatchProgress) => void;
  onSeeked: (from: number, to: number) => void;
  onEnded: () => void;
  /** The file cannot be read any more: the drive was unplugged or the file was moved. */
  onLost: (videoId: string) => void;
  onTitle: (videoId: string, title: string) => void;
  say: (text: string) => void;
}

export interface Playback {
  videoRef: RefObject<HTMLVideoElement | null>;
  bindVideo: RefCallback<HTMLVideoElement>;
  videoEvents: Pick<
    React.VideoHTMLAttributes<HTMLVideoElement>,
    'onLoadedMetadata' | 'onTimeUpdate' | 'onProgress' | 'onPlay' | 'onPause' | 'onWaiting' | 'onEnded' | 'onError'
  >;
  youTubeHost: RefObject<HTMLDivElement | null>;
  bindEmbed: RefCallback<HTMLIFrameElement>;
  youTube: ReturnType<typeof useYouTubePlayer>;
  playing: boolean;
  /** The lecture is loading and will play by itself. */
  starting: boolean;
  /** It played at least once since it was opened. */
  started: boolean;
  error: string | null;
  play: () => void;
  pause: () => void;
  toggle: () => void;
  isPlaying: () => boolean;
  /** The open lecture is loaded and can be controlled. */
  isReady: () => boolean;
  getTime: () => number;
  seek: (time: number) => void;
  /** Jumps and plays now, or as soon as the open lecture is loaded. */
  begin: (at: number | null, play: boolean) => void;
  /** Reports the watched time now, for example before the page closes. */
  saveProgress: () => void;
}

const CANNOT_DECODE =
  'This browser cannot play this video format (often MKV with HEVC or AC-3 sound). Convert it once with: ffmpeg -i lecture.mkv -c:v libx264 -c:a aac lecture.mp4';

export function usePlayback(options: PlaybackOptions): Playback {
  const { video, clock, speed, volume, muted, range } = options;
  const latest = useRef(options);
  latest.current = options;

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const youTubeHost = useRef<HTMLDivElement | null>(null);
  const media = useRef<Media | null>(null);
  /** False from opening a lecture until its first frame is in place. Late events of the last one are ignored. */
  const ready = useRef(false);
  const skipped = useRef({ intro: false, outro: false });
  const lastLost = useRef({ id: '', at: 0 });
  const [playing, setPlaying] = useState(false);
  const [starting, setStarting] = useState(false);
  const [started, setStarted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recorder] = useState(() => new WatchRecorder((progress) => latest.current.onProgress(progress), undefined, isSomebodyThere));
  const [watch] = useState(() => new SpeedWatch((real) => speed.measured(real)));

  const videoId = video?.id;
  const src = video?.src;

  /* ---------- Playing ---------- */

  const play = useCallback(() => {
    void media.current
      ?.play()
      .catch(() => {})
      .finally(() => setStarting(false));
  }, []);

  const loaded = useCallback(
    (opened: VideoItem, duration: number) => {
      const { start } = latest.current;
      const request = start.current?.videoId === opened.id ? start.current : null;
      start.current = null;
      const wanted = request?.at ?? opened.lastPosition;
      // A finished lecture starts again from its beginning
      const at = request?.at != null || (wanted > 1 && wanted < duration - 2) ? Math.max(0, Math.min(duration, wanted)) : 0;
      if (at > 0) media.current?.seek(at);
      ready.current = true;
      clock.set({ time: at, duration });
      if (request?.play) play();
      else setStarting(false);
    },
    [clock, play]
  );

  /* ---------- While it plays ---------- */

  const seek = useCallback(
    (to: number) => {
      const target = media.current;
      const { video: opened, start } = latest.current;
      if (!ready.current && opened) start.current = { videoId: opened.id, at: to, play: start.current?.play ?? false };
      if (!ready.current || !target) return;
      const from = clock.time;
      const end = target.getDuration() || clock.duration;
      const time = Math.max(0, end > 0 ? Math.min(end, to) : to);
      target.seek(time);
      watch.restart();
      clock.set({ time });
      recorder.tick(time, end, speed.wanted(), target.isPlaying());
      latest.current.onSeeked(from, time);
    },
    [clock, recorder, speed, watch]
  );

  const onTime = useCallback(
    (time: number, duration: number, buffered?: number) => {
      if (!ready.current) return;
      const target = media.current;
      const { video: opened, range: loop, skipIntro, skipOutro, say, onEnded } = latest.current;
      const isPlaying = target?.isPlaying() ?? false;
      clock.set({ time, duration, buffered: buffered ?? clock.buffered });
      recorder.tick(time, duration, speed.wanted(), isPlaying);
      if (isPlaying) watch.sample(time, performance.now(), speed.wanted());
      if (!isPlaying || !opened) return;
      if (loop.a !== null && loop.b !== null) return;
      if (skipIntro > 0 && !skipped.current.intro && time < skipIntro && duration > skipIntro + 2) {
        skipped.current.intro = true;
        seek(skipIntro);
        say(`Skipped the intro (${skipIntro}s)`);
      } else if (skipOutro > 0 && !skipped.current.outro && duration > skipOutro + 4 && duration - time <= skipOutro) {
        skipped.current.outro = true;
        target?.pause();
        recorder.tick(duration, duration, 1, false);
        recorder.flush();
        say(`Skipped the outro (${skipOutro}s)`);
        onEnded();
      }
    },
    [clock, recorder, speed, seek, watch]
  );

  const onPlaying = useCallback(
    (now: boolean) => {
      setPlaying(now);
      watch.restart();
      if (now) {
        setStarted(true);
        setStarting(false);
      }
      if (!ready.current) return;
      recorder.tick(media.current?.getTime() ?? clock.time, clock.duration, speed.wanted(), now);
      if (!now) recorder.flush();
    },
    [clock, recorder, speed, watch]
  );

  const finished = useCallback(() => {
    setPlaying(false);
    if (!ready.current) return;
    recorder.tick(clock.duration, clock.duration, speed.wanted(), false);
    recorder.flush();
    latest.current.onEnded();
  }, [clock, recorder, speed]);

  // timeupdate comes only 4 times per second: too rough for a short A-B loop
  const { a, b } = range;
  useEffect(() => {
    if (!playing || a === null || b === null || b <= a) return;
    const timer = window.setInterval(() => {
      const time = media.current?.getTime() ?? 0;
      if (time >= b && speed.getSnapshot().mode !== 'recording') media.current?.seek(a);
    }, 40);
    return () => window.clearInterval(timer);
  }, [playing, a, b, speed]);

  /* ---------- Files and web links ---------- */

  const bindVideo = useCallback(
    (el: HTMLVideoElement | null) => {
      videoRef.current = el;
      if (!el) return;
      media.current = videoMedia(el);
      const disconnect = connectVideo(speed, el);
      return () => {
        disconnect();
        videoRef.current = null;
        media.current = null;
      };
    },
    [speed]
  );

  const metadataReady = useCallback(
    (el: HTMLVideoElement) => {
      const { video: opened, volume: loud, muted: quiet } = latest.current;
      if (!opened || ready.current) return;
      setError(null);
      media.current?.setVolume(loud, quiet);
      loaded(opened, Number.isFinite(el.duration) ? el.duration : opened.duration);
    },
    [loaded]
  );

  const loadFailed = useCallback(
    (el: HTMLVideoElement) => {
      const { video: opened, onLost, start } = latest.current;
      if (!opened || !el.getAttribute('src')) return;
      const wasPlaying = !el.paused;
      recorder.flush();
      setPlaying(false);
      setStarting(false);
      // A missing drive and an unknown format look the same here. Open the file once more:
      // when that fails again at once, it is the format.
      const now = performance.now();
      const again = lastLost.current.id === opened.id && now - lastLost.current.at < 10_000;
      if (opened.sourceType === 'local' && !again && el.error?.code !== MediaError.MEDIA_ERR_DECODE) {
        lastLost.current = { id: opened.id, at: now };
        // As soon as the file is back, go on at the same second
        start.current = { videoId: opened.id, at: clock.time, play: wasPlaying };
        onLost(opened.id);
      } else if (opened.sourceType === 'local') setError(CANNOT_DECODE);
      else setError('This video could not be loaded. Check the link and your internet.');
    },
    [clock, recorder]
  );

  // One <video> element shows every lecture, so the browser goes on allowing it to play by itself.
  const shown = useRef<{ id?: string; src?: string }>({});
  useLayoutEffect(() => {
    const last = shown.current;
    if (last.id === videoId && last.src === src) return; // React may run this again without any change
    shown.current = { id: videoId, src };
    ready.current = false;
    if (last.id !== videoId) {
      const { video: opened, start } = latest.current;
      recorder.open(videoId ?? null);
      skipped.current = { intro: false, outro: false };
      clock.set({ time: opened?.lastPosition ?? 0, duration: opened?.duration ?? 0, buffered: 0 });
      setPlaying(false);
      setStarted(false);
      setError(null);
      setStarting(Boolean(videoId && start.current?.videoId === videoId && start.current.play));
    }
    const el = videoRef.current;
    if (el && (!src || last.src === src)) {
      // Without a new address the browser would just go on with the last lecture
      originals.pause(el);
      originals.load(el);
    } else if (el?.error) loadFailed(el);
    else if (el && el.readyState >= 1) metadataReady(el); // a small file can be faster than React: then its event was missed
  }, [videoId, src, clock, recorder, metadataReady, loadFailed]);
  useEffect(() => () => recorder.flush(), [recorder]);

  const videoEvents = useMemo<Playback['videoEvents']>(
    () => ({
      onLoadedMetadata: ({ currentTarget }) => metadataReady(currentTarget),
      onTimeUpdate: ({ currentTarget: el }) =>
        onTime(el.currentTime, Number.isFinite(el.duration) ? el.duration : (latest.current.video?.duration ?? 0)),
      onProgress: ({ currentTarget: el }) => {
        for (let i = 0; i < el.buffered.length; i++)
          if (el.buffered.start(i) <= el.currentTime + 0.5 && el.buffered.end(i) >= el.currentTime) clock.set({ buffered: el.buffered.end(i) });
      },
      onPlay: () => onPlaying(true),
      onPause: () => onPlaying(false),
      onWaiting: () => watch.restart(),
      onEnded: finished,
      onError: ({ currentTarget }) => loadFailed(currentTarget),
    }),
    [metadataReady, loadFailed, onTime, onPlaying, finished, clock, watch]
  );

  /* ---------- YouTube ---------- */

  const youTube = useYouTubePlayer(video, youTubeHost, speed, {
    onReady: (player, title) => {
      const { video: opened, volume: loud, muted: quiet, onTitle } = latest.current;
      if (!opened) return;
      media.current = player;
      player.setVolume(loud, quiet);
      if (title && title !== opened.title && /^(youtube|watch|video|lesson)/i.test(opened.title.trim())) onTitle(opened.id, title);
      loaded(opened, player.getDuration() || opened.duration);
    },
    onGone: (player) => {
      // The <video> of the next lecture can be there already
      if (media.current === player) media.current = null;
    },
    onTime,
    onPlaying,
    onEnded: finished,
    onError: (message) => {
      setStarting(false);
      setError(message);
    },
  });

  const bindEmbed = useCallback(
    (frame: HTMLIFrameElement | null) => {
      if (!frame) return;
      media.current = plainEmbedMedia(frame, onPlaying);
      return () => {
        media.current = null;
      };
    },
    [onPlaying]
  );

  useEffect(() => media.current?.setVolume(volume, muted), [volume, muted]);

  const begin = useCallback(
    (at: number | null, andPlay: boolean) => {
      const { video: opened, start } = latest.current;
      if (!ready.current) {
        if (opened) start.current = { videoId: opened.id, at, play: andPlay };
        return;
      }
      if (at !== null) seek(at);
      if (andPlay) play();
    },
    [seek, play]
  );
  const pause = useCallback(() => media.current?.pause(), []);
  const isPlaying = useCallback(() => media.current?.isPlaying() ?? false, []);
  const isReady = useCallback(() => ready.current && media.current !== null, []);
  const toggle = useCallback(() => (isPlaying() ? pause() : play()), [isPlaying, pause, play]);
  const getTime = useCallback(() => (ready.current ? media.current?.getTime() : null) ?? clock.time, [clock]);
  const saveProgress = useCallback(() => {
    if (ready.current && media.current)
      recorder.tick(media.current.getTime() || clock.time, clock.duration, speed.wanted(), media.current.isPlaying());
    recorder.flush();
  }, [clock, recorder, speed]);

  return {
    videoRef,
    bindVideo,
    videoEvents,
    youTubeHost,
    bindEmbed,
    youTube,
    playing,
    starting,
    started,
    error,
    play,
    pause,
    toggle,
    isPlaying,
    isReady,
    getTime,
    seek,
    begin,
    saveProgress,
  };
}
