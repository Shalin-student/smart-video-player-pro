import { RefObject, useCallback, useRef, useState } from 'react';
import type { PaintAction } from '../../lib/pauseCanvas';
import type { Picture, Placed } from '../../notebook/boards';
import type { VideoFilters, VideoItem } from '../../types/player';
import { formatTime } from '../../utils/format';
import { downloadUrl, fileNamePart } from '../capture';
import { grabFrame, isMoved, smallCopy } from './frame';
import { canShareScreen, grabScreen, isScreenShared, shareScreen } from './screen';
import type { InNotebook } from './toNotebook';

const load = () => import('./toNotebook');

export interface BoardCardData {
  key: number;
  picture: Picture;
  time: number;
  page: number;
  /** There is more to see than the board: the student can switch between both. */
  canSwap: boolean;
  isWhole: boolean;
  isStandIn: boolean;
  /** The browser can give the real picture from the screen, when the student allows it. */
  canShare: boolean;
  /** Where the board was on the screen, in pixels of the player. */
  from: { left: number; top: number; width: number; height: number } | null;
}

interface Options {
  video: VideoItem | null;
  /** The place of the picture inside the player. */
  area: RefObject<HTMLElement | null>;
  element: RefObject<HTMLVideoElement | null>;
  getTime: () => number;
  filters: VideoFilters;
  notebookOpen: boolean;
  onMessage: (text: string) => void;
}

/** One click: the board of this moment goes into the notebook, with a time that leads back to it. */
export function useBoard(options: Options) {
  const latest = useRef(options);
  latest.current = options;
  const [card, setCard] = useState<BoardCardData | null>(null);
  const shown = useRef<InNotebook | null>(null);
  const busy = useRef(false);
  const count = useRef(0);

  const take = useCallback(async (drawing: readonly PaintAction[]): Promise<Placed | null> => {
    const { video, area, element, getTime, filters, notebookOpen, onMessage } = latest.current;
    if (!video || busy.current) return null;
    // At once, before anything else is loaded: this is the picture that the student wants
    const time = getTime();
    const el = video.sourceType === 'youtube' ? null : element.current;
    let frame = grabFrame(el, filters);
    if (el && !frame) {
      onMessage('Play the video first');
      return null;
    }
    const small = el && !isMoved(filters) ? smallCopy(el) : null;
    const place = area.current;
    busy.current = true;
    try {
      if (video.sourceType !== 'local' && place && isScreenShared()) frame = (await grabScreen(place)) ?? frame;
      const board = await load();
      const done = await board.toNotebook({ video, time, frame, small, drawing, notebookOpen });
      if (done === 'full') {
        onMessage('The notebook has 100 pages. More do not fit.');
        return null;
      }
      if (done === 'there') {
        onMessage(`The board of ${formatTime(time)} is in your notebook already`);
        return null;
      }
      shown.current = done;
      const { part, cut, placed } = done;
      let from: BoardCardData['from'] = null;
      if (frame && place && !done.isStandIn) {
        const shape = frame.width / frame.height;
        const width = Math.min(place.clientWidth, place.clientHeight * shape);
        const height = width / shape;
        from = {
          left: place.offsetLeft + (place.clientWidth - width) / 2 + part.x * width,
          top: place.offsetTop + (place.clientHeight - height) / 2 + part.y * height,
          width: part.w * width,
          height: part.h * height,
        };
      }
      count.current += 1;
      if (!notebookOpen)
        setCard({
          key: count.current,
          picture: cut,
          time,
          page: placed.index + 1,
          canSwap: done.whole !== null,
          isWhole: false,
          isStandIn: done.isStandIn,
          canShare: done.isStandIn && canShareScreen(),
          from,
        });
      return placed;
    } catch {
      onMessage('That did not work. Please try again.');
      return null;
    } finally {
      busy.current = false;
    }
  }, []);

  const close = useCallback(() => setCard(null), []);

  const undo = useCallback(async () => {
    const now = shown.current;
    setCard(null);
    shown.current = null;
    if (now) (await load()).removeBoard(now.store, now.placed);
  }, []);

  /** Asks once for the picture on the screen, and takes it in place of the title picture. */
  const takeReal = useCallback(async () => {
    const now = shown.current;
    if (!(await shareScreen())) {
      latest.current.onMessage('Without your permission, the title picture stays');
      return;
    }
    if (now) (await load()).removeBoard(now.store, now.placed);
    shown.current = null;
    setCard(null);
    // The browser shows a bar now, so the page moves
    await new Promise((done) => setTimeout(done, 500));
    await take([]);
  }, [take]);

  const swap = useCallback(async () => {
    const now = shown.current;
    if (!now?.whole || !card) return;
    const picture = card.isWhole ? now.cut : now.whole;
    now.placed = (await load()).swapPicture(now, picture);
    setCard({ ...card, picture, isWhole: !card.isWhole, page: now.placed.index + 1, from: null });
  }, [card]);

  const save = useCallback(() => {
    if (!card) return;
    const { video } = latest.current;
    downloadUrl(card.picture.dataUrl, `${fileNamePart(video?.title ?? '')}_${formatTime(card.time).replace(/:/g, '-')}.jpg`);
  }, [card]);

  return { take, card, close, undo, swap, save, takeReal };
}
