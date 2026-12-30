import { beforeAll, describe, expect, it, vi } from 'vitest';
import { DrawStore } from '../draw/DrawStore';
import { getActionBounds, PaintAction, TextAction } from '../lib/pauseCanvas';
import { createBlankWhiteboardPage } from '../lib/whiteboardExport';
import { stubCanvas } from './fixtures/canvas';

const box = (id: string, x = 100, y = 100): PaintAction =>
  ({ id, kind: 'rect', color: '#000000', size: 4, x1: x, y1: y, x2: x + 200, y2: y + 100 }) as PaintAction;
const line = (id: string, from: number, to: number): PaintAction =>
  ({
    id,
    kind: 'pen',
    color: '#000000',
    size: 4,
    points: Array.from({ length: 21 }, (_, i) => ({ x: from + ((to - from) * i) / 20, y: 300 })),
  }) as PaintAction;
const drawing = (...actions: PaintAction[]) => {
  const store = new DrawStore([{ ...createBlankWhiteboardPage(), actions }], {});
  store.say = vi.fn();
  return store;
};
const ids = (store: DrawStore) => store.page().actions.map((action) => action.id);

describe('drawing', () => {
  beforeAll(stubCanvas);

  it('goes back and forward step by step, and a new step ends the way forward', () => {
    const store = drawing();
    for (const id of ['a', 'b', 'c']) store.add(store.page().id, [box(id)]);
    store.undo();
    store.undo();
    expect([ids(store), store.get().canUndo, store.get().canRedo]).toEqual([['a'], true, true]);
    store.redo();
    expect(ids(store)).toEqual(['a', 'b']);
    store.add(store.page().id, [box('d')]);
    expect([ids(store), store.get().canRedo]).toEqual([['a', 'b', 'd'], false]);
    store.redo();
    expect(ids(store)).toEqual(['a', 'b', 'd']);
  });

  it('remembers the last 80 steps', () => {
    const store = drawing();
    for (let i = 0; i < 100; i++) store.add(store.page().id, [box(`${i}`)]);
    for (let i = 0; i < 100; i++) store.undo();
    expect(ids(store)).toHaveLength(20);
    expect(store.get().canUndo).toBe(false);
  });

  it('brings back a cleared page', () => {
    const store = drawing(box('a'), box('b'));
    store.clearPage();
    expect(ids(store)).toEqual([]);
    store.undo();
    expect(ids(store)).toEqual(['a', 'b']);
  });

  it('copies between two drawings and never pastes outside of the page', () => {
    const video = drawing(box('a'));
    video.selectAll();
    video.copy();
    const notebook = drawing();
    notebook.area = { w: 600, h: 400 };
    for (let i = 0; i < 30; i++) notebook.paste();
    const pasted = notebook.page().actions;
    expect(pasted).toHaveLength(30);
    expect(new Set(pasted.map((a) => a.id)).size).toBe(30);
    for (const action of pasted) {
      const bounds = getActionBounds(action);
      expect(bounds.x).toBeGreaterThanOrEqual(0);
      expect(bounds.y).toBeGreaterThanOrEqual(0);
      expect(bounds.x + bounds.w).toBeLessThanOrEqual(600);
      expect(bounds.y + bounds.h).toBeLessThanOrEqual(400);
    }
  });

  it('cuts a line at the edge of the selection and takes only the inner part', () => {
    const store = drawing(line('long', 0, 1000));
    store.selectBox(store.page().id, { x: 300, y: 200, w: 300, h: 200 });
    const [inner] = store.chosen();
    expect(store.chosen()).toHaveLength(1);
    const bounds = getActionBounds(inner);
    expect(bounds.x).toBeGreaterThan(290);
    expect(bounds.x + bounds.w).toBeLessThan(612);
    store.removeChosen();
    const rest = store.page().actions.map((a) => getActionBounds(a));
    expect(rest).toHaveLength(2);
    store.undo();
    store.undo();
    expect(ids(store)).toEqual(['long']);
  });

  it('gives the selection the new colour and leaves the rest alone', () => {
    const store = drawing(box('a'), box('b', 700));
    store.selectBox(store.page().id, { x: 50, y: 50, w: 400, h: 300 });
    store.setColor('#ff0000');
    expect(store.page().actions.map((a) => a.color)).toEqual(['#ff0000', '#000000']);
  });

  it('fills a closed shape and says why nothing happens next to it', () => {
    const store = drawing(box('a'));
    store.setColor('#00ff00');
    store.fillAt(store.page().id, { x: 900, y: 800 });
    expect(store.say).toHaveBeenCalledTimes(1);
    store.fillAt(store.page().id, { x: 200, y: 150 });
    expect(store.page().actions[0]).toMatchObject({ fillColor: '#00ff00', fillMode: 'solid' });
  });

  it('puts typed text on the page, changes it, and removes it when nothing is left', () => {
    const store = drawing();
    const at = { pageId: store.page().id, x: 50, y: 60, maxWidth: 400 };
    store.startTyping(at);
    expect(store.finishTyping()).toBeNull();
    store.startTyping(at);
    store.type('Ratio 3 : 5  \n');
    store.finishTyping();
    const text = store.page().actions[0] as TextAction;
    expect(text).toMatchObject({ kind: 'text', text: 'Ratio 3 : 5', x: 50, y: 60 });

    store.editText(at.pageId, text, 400);
    store.finishTyping();
    store.undo();
    expect(ids(store)).toEqual([]); // looking at a text without changing it was no step
    store.redo();

    store.editText(at.pageId, store.page().actions[0] as TextAction, 400);
    store.type('   ');
    store.finishTyping();
    expect(ids(store)).toEqual([]);
  });

  it('breaks long lines between words, and a word only when it has to', () => {
    const store = drawing();
    store.setText({ fontSize: 20 });
    store.startTyping({ pageId: store.page().id, x: 0, y: 0, maxWidth: 100 }); // ten letters
    store.type('one two three four\nabcdefghijklmno');
    store.finishTyping();
    expect((store.page().actions[0] as TextAction).text.split('\n')).toEqual(['one two', 'three four', 'abcdefghij', 'klmno']);
  });

  it('starts clean for the next picture', () => {
    const store = drawing(box('a'));
    store.setTool('pen');
    store.reset([createBlankWhiteboardPage()]);
    expect(store.get()).toMatchObject({ tool: 'none', canUndo: false, selected: [] });
    store.undo();
    expect(ids(store)).toEqual([]);
  });
});
