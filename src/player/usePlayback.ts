import { MutableRefObject, RefCallback, RefObject, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { isSomebodyThere } from '../game/honest';
import { cannotPlay, hasNoEnd, PlayError, whyItFails } from '../lib/damage';
import { getPlayableFile } from '../lib/mediaVault';
import { VideoItem } from '../types/player';
import { formatTime } from '../utils/format';
import { PlaybackClock } from './clock';
import { Media, plainEmbedMedia, videoMedia } from './media';
import { originals } from './speed/originals';
import { SpeedController } from './speed/SpeedController';
import { isApple } from './speed/apple';
import { SpeedWatch } from './speed/SpeedWatch';
import { connectVideo } from './speed/targets';
import { hasUnknownSound } from './unknownSound';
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
  error: PlayError | null;
  /** The browser does not know the format of the sound or of the picture, and plays only the other one. */
  missing: 'sound' | 'picture' | null;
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

/**
 * How far to jump over a damaged place in a file, in seconds. The next readable picture can be ten seconds away.
 * First the same second again: after a computer has slept, only its graphics card may have lost the picture.
 */
const JUMPS = [0, 2, 5, 12, 25, 50];
/** After that much playing, something must have come out of the file. */
const HEARD_MS = 3000;
const ASLEEP_MS = 1800;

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
  /** The damaged place of a file that the player is trying to leave behind. */
  const damage = useRef({ id: '', from: 0, to: 0, tries: 0, wasPlaying: false });
  const [playing, setPlaying] = useState(false);
  const [starting, setStarting] = useState(false);
  const [started, setStarted] = useState(false);
  const [error, setError] = useState<PlayError | null>(null);
  const [missing, setMissing] = useState<Playback['missing']>(null);
  /** Lectures that were looked at already. Nobody has to be told twice. */
  const complete = useRef(new Set<string>());
  const playingSince = useRef(0);
  const [recorder] = useState(() => new WatchRecorder((progress) => latest.current.onProgress(progress), undefined, isSomebodyThere));
  const [watch] = useState(() => new SpeedWatch((real) => speed.measured(real), isApple));

  const videoId = video?.id;
  const src = video?.src;

  /* ---------- Playing ---------- */

  /** Loads the open file once more and goes on at this second. After an error, a <video> does nothing else. */
  const reopen = useCallback((at: number, andPlay: boolean) => {
    const { video: opened, start } = latest.current;
    const el = videoRef.current;
    if (!el || !opened) return;
    start.current = { videoId: opened.id, at, play: andPlay };
    ready.current = false;
    setStarting(andPlay);
    originals.load(el);
  }, []);
  /** An error came in the middle of a lecture. The part before it can still be watched. */
  const isStuck = useCallback(() => ready.current && Boolean(videoRef.current?.error), []);

  const play = useCallback(() => {
    setMissing(null);
    if (isStuck()) return reopen(clock.time, true);
    void media.current
      ?.play()
      .catch(() => {})
      .finally(() => setStarting(false));
  }, [clock, isStuck, reopen]);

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
      if (isStuck()) return reopen(to, damage.current.wasPlaying);
      const from = clock.time;
      const end = target.getDuration() || clock.duration;
      const time = Math.max(0, end > 0 ? Math.min(end, to) : to);
      target.seek(time);
      watch.restart();
      clock.set({ time });
      recorder.tick(time, end, speed.wanted(), target.isPlaying());
      latest.current.onSeeked(from, time);
    },
    [clock, recorder, speed, watch, isStuck, reopen]
  );

  /** A file can play and still be silent or black. The student should not search for the reason in his speakers. */
  const lookForMissing = useCallback(async (opened: VideoItem) => {
    const el = videoRef.current as (HTMLVideoElement & { webkitAudioDecodedByteCount?: number }) | null;
    if (!el || el.muted || el.volume === 0 || performance.now() - playingSince.current < HEARD_MS) return;
    complete.current.add(opened.id);
    const what = el.videoWidth === 0 ? 'picture' : el.webkitAudioDecodedByteCount === 0 && (await hasUnknownSound(opened.id)) ? 'sound' : null;
    if (!what || latest.current.video?.id !== opened.id) return;
    media.current?.pause();
    setMissing(what);
  }, []);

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
      if (time > damage.current.to + 1) damage.current.tries = 0; // it plays behind the damaged place
      if (opened.sourceType === 'local' && !complete.current.has(opened.id)) void lookForMissing(opened);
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
    [clock, recorder, speed, seek, watch, lookForMissing]
  );

  const onPlaying = useCallback(
    (now: boolean) => {
      setPlaying(now);
      playingSince.current = performance.now();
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

  // After a change of the speed, Safari can stand still although it plays. A tiny jump wakes it up
  useEffect(() => {
    if (!isApple || !playing) return;
    let last = { time: -1, at: performance.now() };
    const timer = window.setInterval(() => {
      const el = videoRef.current;
      const now = performance.now();
      if (!el || el.paused || el.seeking || el.readyState < 3 || el.currentTime !== last.time) last = { time: el?.currentTime ?? -1, at: now };
      else if (now - last.at > ASLEEP_MS) {
        last.at = now;
        el.currentTime += 0.01;
      }
    }, 300);
    return () => window.clearInterval(timer);
  }, [playing]);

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

  const explain = useCallback(async (opened: VideoItem, second: number | null) => {
    const isLocal = opened.sourceType === 'local';
    const why = isLocal ? await whyItFails(await getPlayableFile(opened.id), second) : cannotPlay('Check the link and your internet.');
    if (latest.current.video?.id === opened.id) setError(why);
  }, []);

  /** Players on a computer play on behind a damaged place of a file. A browser gives up there, so this helps it over. */
  const leaveDamage = useCallback(
    async (opened: VideoItem) => {
      const last = damage.current;
      // Nothing was played since the last jump: it is still the same place
      const isSame = last.tries > 0 && last.id === opened.id && clock.time > last.from - 1 && clock.time < last.to + 1;
      const { from, tries } = isSame ? last : { from: clock.time, tries: 0 };
      const to = from + (JUMPS[tries] ?? Infinity);
      const file = opened.sourceType === 'local' ? await getPlayableFile(opened.id) : null;
      if (to > clock.duration - 1 || (file && (await hasNoEnd(file)))) return explain(opened, from);
      if (latest.current.video?.id !== opened.id) return;
      damage.current = { id: opened.id, from, to, tries: tries + 1, wasPlaying: last.wasPlaying };
      if (to > from) latest.current.say(`This file is damaged here. Going on at ${formatTime(to)}`);
      reopen(to, last.wasPlaying);
    },
    [clock, explain, reopen]
  );

  const loadFailed = useCallback(
    (el: HTMLVideoElement) => {
      const { video: opened, onLost, start } = latest.current;
      if (!opened || !el.getAttribute('src')) return;
      const wasPlaying = !el.paused;
      damage.current.wasPlaying = wasPlaying;
      recorder.flush();
      setPlaying(false);
      setStarting(false);
      const isDamaged = el.error?.code === MediaError.MEDIA_ERR_DECODE;
      if (isDamaged && clock.time > 0) return void leaveDamage(opened);
      // A missing drive and an unknown format look the same here. Open the file once more:
      // when that fails again at once, it is the format.
      const now = performance.now();
      const again = lastLost.current.id === opened.id && now - lastLost.current.at < 10_000;
      if (opened.sourceType === 'local' && !again && !isDamaged) {
        lastLost.current = { id: opened.id, at: now };
        // As soon as the file is back, go on at the same second
        start.current = { videoId: opened.id, at: clock.time, play: wasPlaying };
        onLost(opened.id);
      } else void explain(opened, null);
    },
    [clock, recorder, explain, leaveDamage]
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
      setMissing(null);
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
      setError(cannotPlay(message));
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
    missing,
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
