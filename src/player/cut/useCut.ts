import { RefObject, useCallback, useEffect, useRef, useState } from 'react';
import type { PaintAction } from '../../lib/pauseCanvas';
import type { Picture, Placed } from '../../notebook/pictures';
import type { VideoFilters, VideoItem } from '../../types/player';
import { formatTime } from '../../utils/format';
import { downloadUrl, fileNamePart } from '../capture';
import type { Part } from './findBoard';
import { grabFrame, isMoved, isReadable, smallCopy } from './frame';
import { canShareScreen, grabScreen, isScreenShared, shareScreen } from './screen';
import type { InNotebook } from './toNotebook';

const load = () => import('./toNotebook');
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** A place on the screen, in pixels of the player. */
export interface Place {
  left: number;
  top: number;
  width: number;
  height: number;
}

export type CutStep =
  /** YouTube hides its picture from apps. The browser can show it, when the student allows that once. */
  | { kind: 'ask' }
  /** The picture stands still, and the student pulls a box over the part that he wants. */
  | { kind: 'pull'; frame: HTMLCanvasElement };

export interface CutCardData {
  key: number;
  picture: Picture;
  time: number;
  page: number;
  /** The real picture could not be read. */
  isStandIn: boolean;
  /** Where the part was on the screen. */
  from: Place | null;
}

/** What is being cut right now. */
interface Job {
  time: number;
  wasPlaying: boolean;
  drawing: readonly PaintAction[];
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
  onMessage: (text: string) => void;
}

/** Cuts a part out of the video. It goes into the notebook at once, with a time that leads back to it. */
export function useCut(options: Options) {
  const latest = useRef(options);
  latest.current = options;
  const [step, setStep] = useState<CutStep | null>(null);
  const [card, setCard] = useState<CutCardData | null>(null);
  /** The small video of the notebook comes to the front for a moment, so that its picture is large enough. */
  const [inFront, setInFront] = useState(false);
  const job = useRef<Job | null>(null);
  const last = useRef<InNotebook | null>(null);
  const count = useRef(0);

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
    async (now: Job, picture: Picture, isStandIn: boolean, from: Place | null) => {
      const { video, notebookOpen, onMessage } = latest.current;
      const into = video && (await load()).toNotebook(video, picture, now.time, notebookOpen);
      if (!into) {
        onMessage('The notebook has 100 pages. More do not fit.');
        end(null);
        return;
      }
      last.current = into;
      count.current += 1;
      if (!notebookOpen) setCard({ key: count.current, picture, time: now.time, page: into.placed.index + 1, isStandIn, from });
      end(into.placed);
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
        if (video) await put(now, await (await load()).standIn(video), true, null);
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
        addDrawing(frame, now.drawing, now.aspect);
        hold(now, frame);
      }),
    [run, hold]
  );

  /** Holds the picture still, so that the student can pull a box. Resolves with the picture in the notebook. */
  const begin = useCallback(
    (drawing: readonly PaintAction[] = []): Promise<Placed | null> => {
      const { video, element, filters, getTime, isPlaying, pause: stop, onMessage } = latest.current;
      if (!video || job.current) return Promise.resolve(null);
      const el = video.sourceType === 'youtube' ? null : element.current;
      const frame = grabFrame(el, filters);
      if (el && !frame) {
        onMessage('Play the video first');
        return Promise.resolve(null);
      }
      setCard(null);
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
            if (drawing.length > 0) (await import('./cutOut')).addDrawing(frame, drawing, now.aspect);
            hold(now, frame);
          });
          void load().catch(() => {}); // it is there when the box is pulled
        } else if (isScreenShared()) void takeFromScreen();
        else if (canShareScreen()) {
          stop();
          setStep({ kind: 'ask' });
        } else void takeStandIn();
      });
    },
    [run, hold, takeFromScreen, takeStandIn]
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

  /** Without a part: the whole board. `place` is where the picture stands on the screen. */
  const take = useCallback(
    (part: Part | null, place: Place) =>
      run(async (now) => {
        const { video } = latest.current;
        const { frame, small, drawing, aspect } = now;
        if (!frame || !video) return;
        const notebook = await load();
        const { x, y, w, h } = part ?? (await notebook.wholeBoard({ video, frame, small, drawing, aspect }));
        await put(now, notebook.toPicture(frame, { x, y, w, h }), false, {
          left: place.left + x * place.width,
          top: place.top + y * place.height,
          width: w * place.width,
          height: h * place.height,
        });
      }),
    [run, put]
  );

  const closeCard = useCallback(() => setCard(null), []);
  const undo = useCallback(async () => {
    const { current } = last;
    setCard(null);
    last.current = null;
    if (current) (await load()).removePicture(current.store, current.placed);
  }, []);
  const save = useCallback(() => {
    if (!card) return;
    const title = latest.current.video?.title ?? '';
    downloadUrl(card.picture.dataUrl, `${fileNamePart(title)}_${formatTime(card.time).replace(/:/g, '-')}.jpg`);
  }, [card]);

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

  return { step, inFront, begin, take, allow, takeStandIn, cancel, card, closeCard, undo, save };
}
