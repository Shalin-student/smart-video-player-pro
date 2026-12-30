import { DrawStore } from '../draw/DrawStore';
import { measuring } from '../draw/text';
import { hasMoment, PILL_BELOW, pillOf } from '../draw/timePill';
import { BoundingBox, getActionBounds, ImageAction, makeActionId, Moment, PaintAction } from '../lib/pauseCanvas';
import {
  createBlankWhiteboardPage,
  isWhiteboardPageNonEmpty,
  MAX_WHITEBOARD_PAGES,
  WHITEBOARD_LOGICAL_H as PAGE_H,
  WHITEBOARD_LOGICAL_W as PAGE_W,
} from '../lib/whiteboardExport';
import { WhiteboardPage } from '../types/player';
import { FIRST_RULE, RULE_STEP } from './pages';

/** A picture for the notebook. */
export interface Picture {
  dataUrl: string;
  width: number;
  height: number;
}

/** Where a picture went. */
export interface Placed {
  pageId: string;
  /** Number of the page, from 0 on. */
  index: number;
  id: string;
  /** The page was made for this picture. */
  onNewPage: boolean;
}

/** Boards stand on the right half of a page, two below each other. The left half stays free for the student's own notes. */
const LEFT = 750;
const WIDTH = PAGE_W - 40 - LEFT;
const HEIGHT = 386;
const GAP = 12;
/** Pictures of a small video get no larger than this, otherwise they are only blurred. */
const LARGER = 2.4;

function sizeOf({ width, height }: Picture): { w: number; h: number } {
  const scale = Math.min(WIDTH / width, HEIGHT / height, LARGER);
  return { w: Math.round(width * scale), h: Math.round(height * scale) };
}

const overlap = (a: BoundingBox, b: BoundingBox) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

function takenBy(action: PaintAction): BoundingBox {
  const box = getActionBounds(action, measuring());
  return hasMoment(action) ? { ...box, h: pillOf(action).y + pillOf(action).h - box.y } : box;
}

/** The first free place on the right half of a page, or null when there is none. */
function freePlace(page: WhiteboardPage, w: number, h: number): number | null {
  const taken = page.actions.filter((action) => action.kind !== 'eraser').map(takenBy);
  for (let y = FIRST_RULE; y + h + PILL_BELOW <= PAGE_H - 16; y += RULE_STEP / 2) {
    const room = { x: LEFT - GAP, y: y - GAP, w: w + 2 * GAP, h: h + PILL_BELOW + 2 * GAP };
    if (!taken.some((box) => overlap(room, box))) return y;
  }
  return null;
}

/** Puts a picture of the board on a page: on page `from` or a later one, where there is room, otherwise on a new one. */
export function placeBoard(store: DrawStore, picture: Picture, moment: Moment, from = 0): Placed | null {
  const { w, h } = sizeOf(picture);
  const { pages } = store.get();
  let index = pages.findIndex((page, i) => i >= from && freePlace(page, w, h) !== null);
  const onNewPage = index < 0;
  let next = pages;
  if (onNewPage) {
    if (pages.length >= MAX_WHITEBOARD_PAGES) return null;
    index = pages.length;
    next = [...pages, createBlankWhiteboardPage(pages[index - 1].paperStyle)];
  }
  const { id: pageId } = next[index];
  const action: ImageAction = {
    id: makeActionId(),
    kind: 'image',
    color: '#0f172a',
    size: 1,
    opacity: 1,
    x: LEFT,
    y: freePlace(next[index], w, h) ?? FIRST_RULE,
    w,
    h,
    dataUrl: picture.dataUrl,
    moment,
  };
  const updatedAt = new Date().toISOString();
  store.commit(next.map((page, i) => (i === index ? { ...page, actions: [...page.actions, action], updatedAt } : page)));
  return { pageId, index, id: action.id, onNewPage };
}

/** Takes a picture away again, together with the page that was made for it. */
export function removeBoard(store: DrawStore, placed: Placed): void {
  const { pages, pageId } = store.get();
  const without = pages.map((page) => (page.id === placed.pageId ? { ...page, actions: page.actions.filter((a) => a.id !== placed.id) } : page));
  const rest = placed.onNewPage ? without.filter((page) => page.id !== placed.pageId || isWhiteboardPageNonEmpty(page)) : without;
  store.commit(rest, { selected: [], pageId: rest.some((page) => page.id === pageId) ? pageId : rest[rest.length - 1].id });
}

/** The page where the next picture belongs: after everything that is there already. */
export function lastUsedPage(pages: WhiteboardPage[]): number {
  for (let index = pages.length - 1; index > 0; index--) if (isWhiteboardPageNonEmpty(pages[index])) return index;
  return 0;
}

/** Is a picture of nearly this second in the notebook already? */
export const hasBoardOf = (pages: WhiteboardPage[], moment: Moment) =>
  pages.some((page) => page.actions.some((a) => hasMoment(a) && a.moment.videoId === moment.videoId && Math.abs(a.moment.time - moment.time) < 0.4));
