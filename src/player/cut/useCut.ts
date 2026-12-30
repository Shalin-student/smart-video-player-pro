import { RefObject, useCallback, useEffect, useRef, useState } from 'react';
import type { PaintAction } from '../../lib/pauseCanvas';
import type { Picture, Placed } from '../../notebook/pictures';
import type { VideoFilters, VideoItem } from '../../types/player';
import type { Part } from './findBoard';
import { grabFrame, isMoved, isReadable, smallCopy } from './frame';
import { canShareScreen, grabScreen, isScreenShared, shareScreen } from './screen';

const load = () => import('./toNotebook');
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

export type CutStep =
  /** YouTube hides its picture from apps. Most browsers can show it, when the student allows that once. */
  | { kind: 'ask'; canShow: boolean }
  /** The picture stands still, and the student pulls a box over the part that he wants. */
  | { kind: 'pull'; frame: HTMLCanvasElement };

/** What is being cut right now. */
interface Job {
  time: number;
  wasPlaying: boolean;
  /** What is drawn on the video: one layer of the student, and one of every friend who draws with him. */
  drawing: readonly (readonly PaintAction[])[];
  small: CanvasRenderingContext2D | null;
  aspect: number;
  frame: HTMLCanvasElement | null;
  busy: boolean;
  resolve: (placed: Placed | null) => void;
}

interface Options {
  video: VideoItem | null;
  /** The place of the picture inside the player. */
  area: RefObject<HTMLElement | null>;
  element: RefObject<HTMLVideoElement | null>;
  getTime: () => number;
  isPlaying: () => boolean;
  play: () => void;
  pause: () => void;
  seek: (time: number) => void;
  filters: VideoFilters;
  notebookOpen: boolean;
  onPlaced: () => void;
  onMessage: (text: string) => void;
}

/**
 * Cuts a part out of the video. It goes into the notebook without a word, with a time that leads back to it. The
 * student finds it there when he opens the notebook.
 */
export function useCut(options: Options) {
  const latest = useRef(options);
  latest.current = options;
  const [step, setStep] = useState<CutStep | null>(null);
  /** The small video of the notebook comes to the front for a moment, so that its picture is large enough. */
  const [inFront, setInFront] = useState(false);
  const job = useRef<Job | null>(null);

  const end = useCallback((placed: Placed | null, playOn = true) => {
    const { current } = job;
    if (!current) return;
    job.current = null;
    setStep(null);
    setInFront(false);
    if (current.wasPlaying && playOn) latest.current.play();
    current.resolve(placed);
  }, []);
  const cancel = useCallback(() => end(null), [end]);

  const put = useCallback(
    async (now: Job, picture: Picture) => {
      const { video, notebookOpen, onMessage } = latest.current;
      const placed = video && (await load()).toNotebook(video, picture, now.time, notebookOpen);
      if (placed) latest.current.onPlaced();
      else onMessage('The notebook has 100 pages. More do not fit.');
      end(placed);
    },
    [end]
  );
  /** Runs one step. When it fails, the video plays on as if nothing had happened. */
  const run = useCallback(
    async (work: (now: Job) => Promise<void>) => {
      const { current } = job;
      if (!current || current.busy) return;
      current.busy = true;
      try {
        await work(current);
      } catch {
        latest.current.onMessage('That did not work. Please try again.');
        end(null);
      } finally {
        current.busy = false;
      }
    },
    [end]
  );

  const hold = useCallback((now: Job, frame: HTMLCanvasElement) => {
    now.frame = frame;
    setStep({ kind: 'pull', frame });
  }, []);

  /** The title picture of a video that hides its own. */
  const takeStandIn = useCallback(
    () =>
      run(async (now) => {
        const { video } = latest.current;
        if (video) await put(now, await (await load()).standIn(video));
      }),
    [run, put]
  );

  const takeFromScreen = useCallback(
    () =>
      run(async (now) => {
        const { area, notebookOpen, pause: stop, seek, play, isPlaying } = latest.current;
        if (notebookOpen) setInFront(true);
        if (!isPlaying()) {
          // A paused YouTube video has titles on it. They go away while it plays
          seek(Math.max(0, now.time - 1));
          play();
          await pause(1100);
        } else if (notebookOpen) await pause(700);
        const frame = area.current && job.current === now ? await grabScreen(area.current) : null;
        if (job.current !== now) return;
        setInFront(false);
        stop();
        if (!frame) throw new Error('no picture');
        const { addDrawing } = await import('./cutOut');
        for (const layer of now.drawing) addDrawing(frame, layer, now.aspect);
        hold(now, frame);
      }),
    [run, hold]
  );

  /** Holds the picture still, so that the student can pull a box. Resolves with the picture in the notebook. */
  const begin = useCallback(
    (drawing: Job['drawing'] = []): Promise<Placed | null> => {
      const { video, element, filters, getTime, isPlaying, pause: stop, onMessage } = latest.current;
      if (!video || job.current) return Promise.resolve(null);
      const el = video.sourceType === 'youtube' ? null : element.current;
      const frame = grabFrame(el, filters);
      if (el && !frame) {
        onMessage('Play the video first');
        return Promise.resolve(null);
      }
      return new Promise((resolve) => {
        const now: Job = {
          time: getTime(),
          wasPlaying: isPlaying(),
          drawing,
          small: el && !isMoved(filters) ? smallCopy(el) : null,
          aspect: frame ? frame.width / frame.height : 16 / 9,
          frame: null,
          busy: false,
          resolve,
        };
        job.current = now;
        if (frame && isReadable(frame)) {
          stop();
          void run(async () => {
            if (drawing.length > 0) {
              const { addDrawing } = await import('./cutOut');
              for (const layer of drawing) addDrawing(frame, layer, now.aspect);
            }
            hold(now, frame);
          });
          void load().catch(() => {}); // it is there when the box is pulled
        } else if (isScreenShared()) void takeFromScreen();
        else {
          stop();
          setStep({ kind: 'ask', canShow: canShareScreen() });
        }
      });
    },
    [run, hold, takeFromScreen]
  );

  /** Asks the browser for the picture of a video that hides it. */
  const allow = useCallback(async () => {
    const { current: now } = job;
    const allowed = await shareScreen();
    if (!now || job.current !== now) return;
    if (!allowed) {
      latest.current.onMessage('Without your permission, its picture stays hidden');
      return;
    }
    setStep(null);
    await takeFromScreen();
  }, [takeFromScreen]);

  const take = useCallback(
    (part: Part) =>
      run(async (now) => {
        if (now.frame) await put(now, (await load()).toPicture(now.frame, part));
      }),
    [run, put]
  );
  const findBoard = useCallback(async (): Promise<Part | null> => {
    const { current: now } = job;
    const { video } = latest.current;
    if (!now?.frame || !video) return null;
    try {
      return await (await load()).wholeBoard({ ...now, drawing: now.drawing.flat(), video, frame: now.frame });
    } catch {
      return null;
    }
  }, []);

  // Another lecture was opened, or the student left fullscreen: nothing is cut any more
  const videoId = options.video?.id;
  useEffect(() => () => end(null, false), [videoId, end]);
  const isCutting = step !== null;
  useEffect(() => {
    if (!isCutting) return;
    const onChange = () => !document.fullscreenElement && cancel();
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, [isCutting, cancel]);

  return { step, inFront, begin, take, findBoard, allow, takeStandIn, cancel };
}
