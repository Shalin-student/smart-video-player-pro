import { DrawStore, Typing, Written } from '../draw/DrawStore';
import { textTop, wrapText } from '../draw/text';
import { lineStepOf, makeActionId, TextAction, TextFormatting } from '../lib/pauseCanvas';
import {
  createBlankWhiteboardPage,
  isWhiteboardPageNonEmpty,
  MAX_WHITEBOARD_PAGES,
  WHITEBOARD_LOGICAL_H as PAGE_H,
  WHITEBOARD_LOGICAL_W as PAGE_W,
} from '../lib/whiteboardExport';
import { isApp } from '../phone/bridge';
import { onCollectDrafts, waitingDrafts } from '../phone/drafts';
import { WhiteboardPage } from '../types/player';

/** The lines of the paper, as they are drawn in `drawWhiteboardPaper`. */
export const FIRST_RULE = 64;
export const RULE_STEP = 42;
export const LAST_RULE = FIRST_RULE + RULE_STEP * 19;
const MARGIN = 88;
/** Letters stand a bit above the line. */
const ABOVE_RULE = 8;
const RIGHT_EDGE = PAGE_W - 34;

export interface Place {
  x: number;
  y: number;
  lineStep?: number;
}

const isLined = (page: WhiteboardPage) => (page.paperStyle ?? 'lined') === 'lined';
const stepFor = (format: TextFormatting) => RULE_STEP * Math.max(1, Math.ceil((format.fontSize * 1.1) / RULE_STEP));
const rowY = (rule: number, format: TextFormatting) => textTop(rule - ABOVE_RULE, format);

/** Where text goes that is typed at this point: anywhere from left to right, and on the next line of lined paper. */
export function placeAt(page: WhiteboardPage, x: number, y: number, format: TextFormatting): Place {
  const left = Math.max(10, Math.min(PAGE_W - 60, x - 10));
  if (!isLined(page)) return { x: left, y: Math.max(6, Math.min(PAGE_H - 52, y - 6 - format.fontSize * 0.62)) };
  const row = Math.max(0, Math.min(19, Math.ceil((y - FIRST_RULE) / RULE_STEP)));
  return { x: left, y: rowY(FIRST_RULE + row * RULE_STEP, format), lineStep: stepFor(format) };
}

/** The first row of a page. */
export const firstPlace = (page: WhiteboardPage, format: TextFormatting) =>
  isLined(page) ? placeAt(page, MARGIN + 10, FIRST_RULE + RULE_STEP, format) : placeAt(page, 66, 78, format);

/** Room for text on the right of a point. */
export const textWidth = (x: number) => Math.max(60, RIGHT_EDGE - x - 10);

/** The same, but the text also ends in front of a picture that stands next to it. */
export function textRoom(page: WhiteboardPage, { x, y }: Pick<Place, 'x' | 'y'>): number {
  let end = RIGHT_EDGE;
  for (const action of page.actions)
    if (action.kind === 'image' && action.x > x + 60 && action.y < y + 4 * RULE_STEP && action.y + action.h > y) end = Math.min(end, action.x - 14);
  return Math.max(60, end - x - 10);
}

/** The rule below a row, or null when this is not a row of the paper. */
function ruleOf(place: Pick<Typing, 'y' | 'lineStep'>, format: TextFormatting): number | null {
  if (!place.lineStep) return null;
  const rule = place.y - rowY(0, format);
  return Math.round((rule - FIRST_RULE) / RULE_STEP) * RULE_STEP + FIRST_RULE;
}

/** The row below a text. Null when the page ends there. */
export function placeBelow(page: WhiteboardPage, text: Pick<Typing, 'x' | 'y' | 'lineStep'>, lines: number, format: TextFormatting): Place | null {
  const rule = isLined(page) ? ruleOf(text, format) : null;
  if (rule !== null) {
    const next = rule + lines * (text.lineStep ?? RULE_STEP);
    return next > LAST_RULE ? null : { x: text.x, y: rowY(next, format), lineStep: stepFor(format) };
  }
  const y = text.y + lines * lineStepOf({ fontSize: format.fontSize, lineStep: text.lineStep });
  return y > PAGE_H - 52 ? null : { x: text.x, y, lineStep: text.lineStep };
}

/** The text in the row above or below, to go there with the arrow keys. */
export function textNear(page: WhiteboardPage, at: Pick<Typing, 'x' | 'y' | 'actionId'>, direction: 1 | -1): TextAction | null {
  let best: TextAction | null = null;
  let bestGap = RULE_STEP * 1.6;
  for (const action of page.actions) {
    if (action.kind !== 'text' || action.id === at.actionId) continue;
    const top = direction < 0 ? action.y + (action.text.split('\n').length - 1) * lineStepOf(action) : action.y;
    const gap = (top - at.y) * direction;
    if (gap <= 6 || gap >= bestGap || Math.abs(action.x - at.x) > 260) continue;
    best = action;
    bestGap = gap;
  }
  return best;
}

/** A very old version kept typed text apart from the drawing. Here it becomes normal text. */
export function withNormalText(page: WhiteboardPage): WhiteboardPage {
  const old = page.docText?.trim();
  if (!old) return page;
  const format: TextFormatting = { fontSize: 22, bold: true, italic: false, underline: false, strikethrough: false, align: 'left', bgFill: false };
  const text: TextAction = {
    ...format,
    id: makeActionId(),
    kind: 'text',
    color: '#0f172a',
    size: 1,
    x: 42,
    y: 34,
    lineStep: 34,
    text: wrapText(old, format, PAGE_W - 104),
  };
  return { ...page, docText: '', actions: [text, ...page.actions] };
}

/** What does not fit on a page goes on in the first row of the next one, which is added when it does not exist. */
export function flowOver(store: DrawStore, written: Written): Written {
  let { text } = written;
  let { pages } = store.get();
  let index = pages.findIndex((page) => page.id === written.pageId);
  for (;;) {
    const lines = text.text.split('\n');
    const room = Math.max(1, Math.floor((PAGE_H - 14 - text.y) / lineStepOf(text)));
    const isLast = index === pages.length - 1;
    if (lines.length <= room || (isLast && pages.length >= MAX_WHITEBOARD_PAGES)) break;
    const kept: TextAction = { ...text, text: lines.slice(0, room).join('\n') };
    if (isLast) pages = [...pages, createBlankWhiteboardPage(pages[index].paperStyle)];
    const next = pages[index + 1];
    const rest: TextAction = { ...text, id: makeActionId(), ...firstPlace(next, text), text: lines.slice(room).join('\n') };
    pages = pages.map((page, i) => {
      if (i === index) return { ...page, actions: page.actions.map((a) => (a.id === kept.id ? kept : a)) };
      return i === index + 1 ? { ...page, actions: [...page.actions, rest], updatedAt: new Date().toISOString() } : page;
    });
    text = rest;
    index += 1;
  }
  if (text !== written.text) store.amend(pages, { pageId: pages[index].id });
  return { pageId: pages[index].id, text };
}

/** Where to write on: below the last text of a page. Null when the page is full. */
export function nextPlace(page: WhiteboardPage, format: TextFormatting): Place | null {
  let last: TextAction | null = null;
  for (const action of page.actions) if (action.kind === 'text' && (!last || endOf(action) > endOf(last))) last = action;
  if (!last) return firstPlace(page, format);
  return placeBelow(page, last, last.text.split('\n').length, format);
}
const endOf = (text: TextAction) => text.y + text.text.split('\n').length * lineStepOf(text);

/** Adds a page at the end. Returns null when there are enough of them. */
export function addPage(store: DrawStore): WhiteboardPage | null {
  store.finishTyping();
  const { pages } = store.get();
  if (pages.length >= MAX_WHITEBOARD_PAGES) return null;
  const page = createBlankWhiteboardPage(pages[pages.length - 1].paperStyle);
  store.commit([...pages, page], { pageId: page.id, selected: [] });
  return page;
}

export function deletePage(store: DrawStore, pageId: string): void {
  store.set({ typing: null, selected: [] });
  const { pages } = store.get();
  const index = pages.findIndex((page) => page.id === pageId);
  if (pages.length < 2 || index < 0) return;
  const rest = pages.filter((page) => page.id !== pageId);
  store.commit(rest, { pageId: rest[Math.min(index, rest.length - 1)].id });
}

export const setPaper = (store: DrawStore, pageId: string, paperStyle: WhiteboardPage['paperStyle']) =>
  store.commit(store.get().pages.map((page) => (page.id === pageId ? { ...page, paperStyle } : page)));

/** While the last two pages are empty, scrolling on adds no further one. */
export const mayGrow = (pages: WhiteboardPage[]) => pages.length < 2 || pages.slice(-2).some(isWhiteboardPageNonEmpty);

/* ---------- Drafts ---------- */

export interface Draft {
  store: DrawStore;
  /** What the pages had in them when they were saved last. */
  saved: string;
  /** Where the student was. */
  top: number;
  zoom: number;
  /** Pictures that came from the video while the notebook was closed. */
  fresh: string[];
}

/**
 * What was written stays in memory for every lecture until the app is closed. It is saved for good only with
 * "Export PDF", as the student wants it.
 */
const drafts = new Map<string, Draft>();

const contentOf = (pages: WhiteboardPage[]) =>
  pages
    .filter(isWhiteboardPageNonEmpty)
    .map((page) => `${page.id} ${page.updatedAt}`)
    .join('|');

const isUnsaved = ({ store, saved }: Draft) => {
  const { pages, typing } = store.get();
  const now = contentOf(pages);
  return Boolean(typing?.value.trim()) || (now !== '' && now !== saved);
};

export const hasUnsavedNotebook = () => [...drafts.values()].some(isUnsaved);

/** The page in the middle of the screen, or the one where the student was last. */
export const pageOnScreen = ({ store, top }: Draft) => Math.max(0, Math.min(store.get().pages.length - 1, Math.floor(top + 0.42)));

/** The pages as they would be if the student stopped typing now. */
function pagesNow(store: DrawStore): WhiteboardPage[] {
  const now = store.get();
  if (!now.typing) return now.pages;
  const copy = new DrawStore(now.pages, now);
  copy.flow = (written) => flowOver(copy, written);
  copy.finishTyping();
  return copy.get().pages;
}
if (isApp)
  onCollectDrafts(() =>
    [...drafts].filter(([, draft]) => isUnsaved(draft)).map(([videoId, { store, top, zoom }]) => ({ videoId, pages: pagesNow(store), top, zoom }))
  );

let isGuarded = false;
/** The browser asks before it closes the app while something is not saved. */
function guardDrafts(): void {
  if (isGuarded || typeof window === 'undefined') return;
  isGuarded = true;
  window.addEventListener('beforeunload', (event) => {
    if (hasUnsavedNotebook()) event.preventDefault();
  });
}

/** The notebook of a lecture as the student left it, otherwise as it was saved. */
export function openDraft(videoId: string, savedPages: WhiteboardPage[] = []): Draft {
  const saved = contentOf(savedPages);
  const old = drafts.get(videoId);
  if (old && (isUnsaved(old) || old.saved === saved)) return old;
  // Android has closed the app before this one was saved
  const kept = isApp ? waitingDrafts.get(videoId) : undefined;
  if (kept) waitingDrafts.delete(videoId);
  const pages = kept?.pages ?? (savedPages.length > 0 ? savedPages.map(withNormalText) : [createBlankWhiteboardPage('lined')]);
  const store = new DrawStore(pages, { color: '#0f172a' });
  store.flow = (written) => flowOver(store, written);
  const draft: Draft = { store, saved, top: kept?.top ?? 0, zoom: kept?.zoom ?? 0, fresh: [] };
  drafts.set(videoId, draft);
  guardDrafts();
  return draft;
}

/** The pages as they are now, also when they are not saved. Null when this notebook was not open yet. */
export const writtenPages = (videoId: string): WhiteboardPage[] | null =>
  drafts.get(videoId)?.store.get().pages ?? (isApp ? waitingDrafts.get(videoId)?.pages : null) ?? null;

export function markSaved(videoId: string): void {
  const draft = drafts.get(videoId);
  if (draft) draft.saved = contentOf(draft.store.get().pages);
}
