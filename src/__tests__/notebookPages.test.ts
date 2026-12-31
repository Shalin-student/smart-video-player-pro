import { beforeAll, describe, expect, it } from 'vitest';
import { DrawStore } from '../draw/DrawStore';
import { lineStepOf, PaintAction, TextAction } from '../lib/pauseCanvas';
import { createBlankWhiteboardPage, MAX_WHITEBOARD_PAGES, WHITEBOARD_LOGICAL_H, WHITEBOARD_LOGICAL_W } from '../lib/whiteboardExport';
import {
  addPage,
  deletePage,
  FIRST_RULE,
  firstPlace,
  hasUnsavedNotebook,
  LAST_RULE,
  markSaved,
  mayGrow,
  nextPlace,
  openDraft,
  placeAt,
  placeBelow,
  RULE_STEP,
  setPaper,
  textNear,
  textWidth,
  withNormalText,
} from '../notebook/pages';
import { WhiteboardPage } from '../types/player';
import { stubCanvas } from './fixtures/canvas';

const FORMAT = { fontSize: 28, bold: true, italic: false, underline: false, strikethrough: false, align: 'left' as const, bgFill: false };
let lecture = 0;
const notebook = (pages?: WhiteboardPage[]) => openDraft(`lecture-${++lecture}`, pages);
const write = (store: DrawStore, value: string, page = store.page()) => {
  const place = nextPlace(page, store.get().text) ?? firstPlace(page, store.get().text);
  store.startTyping({ pageId: page.id, ...place, maxWidth: textWidth(place.x) });
  store.type(value);
  return store.finishTyping()!;
};
const texts = (page: WhiteboardPage) => page.actions.filter((a): a is TextAction => a.kind === 'text');

describe('notebook', () => {
  beforeAll(stubCanvas);

  it('puts every click on a line of the paper', () => {
    const page = createBlankWhiteboardPage('lined');
    const rows = new Set<number>();
    for (let y = 0; y <= WHITEBOARD_LOGICAL_H; y += 7) {
      const place = placeAt(page, 500, y, FORMAT);
      rows.add(place.y);
      expect(place.x).toBe(490);
      expect(place.lineStep).toBe(RULE_STEP);
    }
    const sorted = [...rows].sort((a, b) => a - b);
    expect(sorted).toHaveLength(20);
    for (let i = 1; i < sorted.length; i++) expect(sorted[i] - sorted[i - 1]).toBeCloseTo(RULE_STEP, 6);
    // Large letters take two lines
    expect(placeAt(page, 500, 300, { ...FORMAT, fontSize: 60 }).lineStep).toBe(RULE_STEP * 2);
    // On plain paper text goes exactly where the click was
    expect(placeAt(createBlankWhiteboardPage('plain'), 500, 301, FORMAT).y).not.toBe(placeAt(createBlankWhiteboardPage('plain'), 500, 302, FORMAT).y);
    expect(placeAt(page, 5000, 300, FORMAT).x).toBeLessThan(WHITEBOARD_LOGICAL_W);
  });

  it('goes on in the row below, until the page is full', () => {
    const page = createBlankWhiteboardPage('lined');
    let place = firstPlace(page, FORMAT);
    let rows = 1;
    for (let next = placeBelow(page, place, 1, FORMAT); next; next = placeBelow(page, next, 1, FORMAT)) {
      expect(next.y - place.y).toBeCloseTo(RULE_STEP, 6);
      place = next;
      rows += 1;
    }
    expect(rows).toBe((LAST_RULE - FIRST_RULE) / RULE_STEP);
  });

  it('lets a long text flow over as many pages as it needs, without losing a line', () => {
    const { store } = notebook();
    const lines = Array.from({ length: 70 }, (_, i) => `Line ${i + 1}`);
    const end = write(store, lines.join('\n'));
    const { pages, pageId } = store.get();
    expect(pages).toHaveLength(4);
    expect(end.pageId).toBe(pages[3].id);
    expect(pageId).toBe(pages[3].id);
    expect(pages.flatMap((page) => texts(page).flatMap((text) => text.text.split('\n')))).toEqual(lines);
    for (const page of pages)
      for (const text of texts(page)) expect(text.y + text.text.split('\n').length * lineStepOf(text)).toBeLessThan(WHITEBOARD_LOGICAL_H);
    // It was one step
    store.undo();
    expect(store.get().pages).toHaveLength(1);
    expect(texts(store.page())).toHaveLength(0);
  });

  it('finds the text above and below for the arrow keys', () => {
    const { store } = notebook();
    const first = write(store, 'one').text;
    const second = write(store, 'two').text;
    expect(textNear(store.page(), { x: second.x, y: second.y, actionId: second.id }, -1)?.text).toBe('one');
    expect(textNear(store.page(), { x: first.x, y: first.y, actionId: first.id }, 1)?.text).toBe('two');
    expect(textNear(store.page(), { x: first.x, y: first.y, actionId: first.id }, -1)).toBeNull();
  });

  it('turns the typed text of a very old notebook into normal text', () => {
    const old = { ...createBlankWhiteboardPage('grid'), docText: 'Old note\nsecond line' } as WhiteboardPage;
    const { store } = notebook([old]);
    expect(texts(store.page()).map((text) => text.text)).toEqual(['Old note\nsecond line']);
    expect(store.page().docText).toBe('');
    expect(withNormalText(store.page())).toBe(store.page());
  });

  it('adds pages on the same paper, deletes them, and brings a deleted one back', () => {
    const { store } = notebook();
    setPaper(store, store.page().id, 'grid');
    write(store, 'first page');
    const added = addPage(store)!;
    expect(added.paperStyle).toBe('grid');
    write(store, 'second page');
    deletePage(store, added.id);
    expect(store.get().pages).toHaveLength(1);
    expect(texts(store.page())[0].text).toBe('first page');
    store.undo();
    expect(store.get().pages.map((page) => texts(page)[0]?.text)).toEqual(['first page', 'second page']);
    // The last page stays
    deletePage(store, store.get().pages[0].id);
    deletePage(store, store.get().pages[0].id);
    expect(store.get().pages).toHaveLength(1);
  });

  it('stops at the highest number of pages', () => {
    const { store } = notebook(Array.from({ length: MAX_WHITEBOARD_PAGES }, () => createBlankWhiteboardPage()));
    expect(addPage(store)).toBeNull();
    store.set({ pageId: store.get().pages[MAX_WHITEBOARD_PAGES - 1].id });
    const lines = Array.from({ length: 60 }, (_, i) => `${i}`);
    write(store, lines.join('\n'));
    expect(store.get().pages).toHaveLength(MAX_WHITEBOARD_PAGES);
    expect(texts(store.page())[0].text.split('\n')).toEqual(lines);
  });

  it('adds no more pages by scrolling while the last two are empty', () => {
    const full = { ...createBlankWhiteboardPage(), actions: [{ id: 'x' } as PaintAction] };
    const empty = createBlankWhiteboardPage();
    expect(mayGrow([empty])).toBe(true);
    expect(mayGrow([full, empty])).toBe(true);
    expect(mayGrow([full, empty, empty])).toBe(false);
    expect(mayGrow([empty, empty, full])).toBe(true);
  });

  it('keeps what was written for each lecture, and knows whether it is saved', () => {
    const { store } = notebook();
    const id = `lecture-${lecture}`;
    expect(hasUnsavedNotebook()).toBe(true); // from the tests above
    write(store, 'not saved yet');
    expect(openDraft(id).store).toBe(store);
    markSaved(id);
    expect(openDraft(id, store.get().pages).store).toBe(store);
    // Another tab or a restored backup has newer pages, and nothing here is unsaved: those are shown
    const newer = [{ ...createBlankWhiteboardPage(), docText: 'from the backup' }];
    expect(texts(openDraft(id, newer).store.page())[0].text).toBe('from the backup');
  });
});
