import { useSyncExternalStore } from 'react';
import {
  BoundingBox,
  BrushStyle,
  cloneActionsGroup,
  extractMarqueeRegionActions,
  getGroupBounds,
  hitTestFillTarget,
  InkPoint,
  isOpenLineLikeShape,
  isShapeTool,
  makeActionId,
  MS_PAINT_BRUSHES,
  PaintAction,
  PaintTool,
  ShapeFillMode,
  TextAction,
  TextFormatting,
  translateAction,
} from '../lib/pauseCanvas';
import { WhiteboardPage } from '../types/player';
import { measuring, wrapText } from './text';

/** Text that is being typed. It becomes a part of the drawing with `finishTyping`. */
export interface Typing {
  pageId: string;
  /** The text on the page that is changed, or null for a new one. */
  actionId: string | null;
  x: number;
  y: number;
  value: string;
  /** Longer lines are broken at this width. */
  maxWidth: number;
  lineStep?: number;
  /** Shows where text will go without opening the keyboard of a phone. */
  quiet?: boolean;
}

/** Where the end of a typed text is. */
export interface Written {
  pageId: string;
  text: TextAction;
}

export interface DrawState {
  pages: WhiteboardPage[];
  /** The page of the selection and of the keyboard commands. */
  pageId: string;
  tool: PaintTool;
  brush: BrushStyle;
  size: number;
  /** In percent. */
  opacity: number;
  color: string;
  fill: ShapeFillMode;
  text: TextFormatting;
  selected: string[];
  typing: Typing | null;
  /** Space is held down: whatever is taken stays where it is, and a copy of it moves. */
  copying: boolean;
  /** A finger draws. Off as soon as a pen is used, so that the hand on the screen draws nothing. */
  fingerDraws: boolean;
  penSeen: boolean;
  canUndo: boolean;
  canRedo: boolean;
}

const MAX_UNDO = 80;
const COPY_OFFSET = 26;
const isErasable = (action: PaintAction) => action.kind === 'text' || isShapeTool(action.kind);

/** Everything about one drawing (or one notebook) that is not on the screen. Lives outside React, so drawing stays fast. */
export class DrawStore {
  private state: DrawState;
  private readonly listeners = new Set<() => void>();
  private past: WhiteboardPage[][] = [];
  private future: WhiteboardPage[][] = [];
  /** One for the whole app: a drawing from the video can go into the notebook. */
  private static clipboard: PaintAction[] = [];
  /** Size of a page in its own units. */
  area = { w: 1480, h: 920 };
  /** Short messages for the student. */
  say: (text: string) => void = () => {};
  /** Drops the line that is being drawn. False: it is too long to be a mistake, so it goes on. */
  cancelDrawing: () => boolean = () => true;
  /** The notebook lets a long text go on on the next page. */
  flow: (written: Written) => Written = (written) => written;
  /** Gives the keyboard back to the text that is being typed. */
  focusTyping: () => void = () => {};

  constructor(pages: WhiteboardPage[], start: Partial<DrawState>) {
    this.state = {
      pages,
      pageId: pages[0].id,
      tool: 'none',
      brush: 'brush',
      size: 7,
      opacity: 100,
      color: '#ffe033',
      fill: 'none',
      text: { fontSize: 28, bold: true, italic: false, underline: false, strikethrough: false, align: 'left', bgFill: false },
      selected: [],
      typing: null,
      copying: false,
      fingerDraws: true,
      penSeen: false,
      canUndo: false,
      canRedo: false,
      ...start,
    };
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  readonly get = (): DrawState => this.state;
  set(patch: Partial<DrawState>): void {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((listener) => listener());
  }

  page(id = this.state.pageId): WhiteboardPage {
    return this.state.pages.find((page) => page.id === id) ?? this.state.pages[0];
  }

  /* ---------- Changes that can be undone ---------- */

  commit(pages: WhiteboardPage[], also: Partial<DrawState> = {}): void {
    this.past = [...this.past.slice(1 - MAX_UNDO), this.state.pages];
    this.future = [];
    this.set({ pages, ...also, canUndo: true, canRedo: false });
  }

  /** Changes the last step instead of adding one. */
  amend(pages: WhiteboardPage[], also: Partial<DrawState> = {}): void {
    this.set({ pages, ...also });
  }

  change(pageId: string, update: (actions: PaintAction[]) => PaintAction[], also?: Partial<DrawState>): void {
    const updatedAt = new Date().toISOString();
    this.commit(
      this.state.pages.map((page) => (page.id === pageId ? { ...page, actions: update(page.actions), updatedAt } : page)),
      also
    );
  }

  readonly undo = (): void => {
    this.finishTyping();
    const pages = this.past.pop();
    if (!pages) return;
    this.future.push(this.state.pages);
    this.show(pages);
  };
  readonly redo = (): void => {
    this.finishTyping();
    const pages = this.future.pop();
    if (!pages) return;
    this.past.push(this.state.pages);
    this.show(pages);
  };
  private show(pages: WhiteboardPage[]): void {
    const { pageId } = this.state;
    this.set({
      pages,
      pageId: pages.some((page) => page.id === pageId) ? pageId : pages[pages.length - 1].id,
      selected: [],
      canUndo: this.past.length > 0,
      canRedo: this.future.length > 0,
    });
  }

  readonly clearPage = (pageId = this.state.pageId): void => {
    this.set({ typing: null, selected: [] });
    if (this.page(pageId).actions.length > 0 || this.page(pageId).docText)
      this.commit(this.state.pages.map((page) => (page.id === pageId ? { ...page, actions: [], docText: '' } : page)));
  };

  /** Starts again with an empty drawing. The tools stay as they are. */
  reset(pages: WhiteboardPage[]): void {
    this.past = [];
    this.future = [];
    this.set({ pages, pageId: pages[0].id, tool: 'none', selected: [], typing: null, copying: false, canUndo: false, canRedo: false });
  }

  /* ---------- Tools ---------- */

  readonly setTool = (tool: PaintTool): void => {
    if (tool !== 'none') this.finishTyping();
    this.set({ tool, selected: tool === 'select' ? this.state.selected : [] });
  };
  /** The same button again puts the tool away. */
  readonly toggleTool = (tool: PaintTool): void => this.setTool(this.state.tool === tool ? 'none' : tool);

  readonly setBrush = (brush: BrushStyle): void => {
    this.setTool('pen');
    this.set({ brush, opacity: MS_PAINT_BRUSHES.find((b) => b.id === brush)?.defaultOpacity ?? 100 });
  };

  readonly setColor = (color: string): void => {
    const { tool, selected, pageId } = this.state;
    if (tool === 'eraser' || tool === 'eyedropper') this.setTool('pen');
    this.set({ color });
    if (selected.length > 0)
      this.change(pageId, (actions) => actions.map((a) => (selected.includes(a.id) && a.kind !== 'eraser' ? { ...a, color } : a)));
  };

  readonly setText = (patch: Partial<TextFormatting>): void => {
    const { selected, pageId } = this.state;
    this.set({ text: { ...this.state.text, ...patch } });
    const isChosenText = (a: PaintAction): a is TextAction => a.kind === 'text' && selected.includes(a.id);
    if (this.page().actions.some(isChosenText)) this.change(pageId, (actions) => actions.map((a) => (isChosenText(a) ? { ...a, ...patch } : a)));
  };

  /* ---------- Selection ---------- */

  /** Selects something without the Select tool: it can be moved and changed at once, and a tap elsewhere goes on with the text. */
  choose(pageId: string, ids: string[]): void {
    this.finishTyping();
    this.set({ tool: 'none', pageId, selected: ids });
  }

  chosen(): PaintAction[] {
    const { selected } = this.state;
    return this.page().actions.filter((action) => selected.includes(action.id));
  }

  /** Selects what is inside the box. Lines that go out of it are cut at its edges. */
  selectBox(pageId: string, box: BoundingBox): void {
    const { nextActions, selectedIds, didSplit } = extractMarqueeRegionActions(this.page(pageId).actions, box, measuring());
    if (didSplit) this.change(pageId, () => nextActions, { pageId, selected: selectedIds });
    else this.set({ pageId, selected: selectedIds });
  }

  readonly selectAll = (): void => {
    const ids = this.page()
      .actions.filter((a) => a.kind !== 'eraser')
      .map((a) => a.id);
    if (ids.length === 0) return;
    this.setTool('select');
    this.set({ selected: ids });
  };

  readonly removeChosen = (): void => {
    const { selected, pageId } = this.state;
    if (selected.length > 0) this.change(pageId, (actions) => actions.filter((a) => !selected.includes(a.id)), { selected: [] });
  };

  add(pageId: string, actions: PaintAction[], also?: Partial<DrawState>): void {
    this.change(pageId, (old) => [...old, ...actions], also);
  }

  readonly duplicateChosen = (): void => {
    const copies = cloneActionsGroup(this.chosen(), COPY_OFFSET, COPY_OFFSET);
    if (copies.length > 0) this.add(this.state.pageId, copies, { selected: copies.map((a) => a.id) });
  };

  /** Keeps a copy of the selection. Returns its text, for other programs. */
  copy(): string | null {
    const chosen = this.chosen();
    if (chosen.length === 0) return null;
    DrawStore.clipboard = chosen;
    this.say(`${chosen.length} ${chosen.length === 1 ? 'thing' : 'things'} copied`);
    return chosen
      .filter((a) => a.kind === 'text')
      .map((a) => a.text)
      .join('\n');
  }

  readonly paste = (): void => {
    if (DrawStore.clipboard.length === 0) return;
    // A bit further than the last one, but always on the page
    const moved = cloneActionsGroup(DrawStore.clipboard, COPY_OFFSET, COPY_OFFSET);
    const box = getGroupBounds(
      moved,
      moved.map((a) => a.id),
      measuring()
    );
    const inside = (from: number, size: number, room: number) =>
      from + size > room ? Math.max(12, room - size - 12) - from : Math.max(0, 12 - from);
    const copies = box ? cloneActionsGroup(moved, inside(box.x, box.w, this.area.w), inside(box.y, box.h, this.area.h)) : moved;
    DrawStore.clipboard = copies;
    this.setTool('select');
    this.add(this.state.pageId, copies, { selected: copies.map((a) => a.id) });
  };

  nudge(dx: number, dy: number): void {
    const { selected, pageId } = this.state;
    if (selected.length > 0) this.change(pageId, (actions) => actions.map((a) => (selected.includes(a.id) ? translateAction(a, dx, dy) : a)));
  }

  /* ---------- Fill and erase ---------- */

  fillAt(pageId: string, point: InkPoint): void {
    const { color, opacity } = this.state;
    const hit = hitTestFillTarget(this.page(pageId).actions, point.x, point.y, measuring());
    if (!hit) {
      this.say('Tap inside a closed shape, a closed line or a text');
      return;
    }
    this.change(pageId, (actions) =>
      actions.map((a) => {
        if (a.id !== hit.id) return a;
        if (a.kind === 'text') return { ...a, bgFill: true, bgColor: color };
        if (a.kind === 'pen') return { ...a, fillColor: color, opacity: opacity / 100 };
        return isShapeTool(a.kind) && !isOpenLineLikeShape(a.kind)
          ? ({ ...a, fillColor: color, fillMode: 'solid', opacity: opacity / 100 } as PaintAction)
          : a;
      })
    );
  }

  /** The eraser removes a shape or a text at once. Returns false when it has to rub instead. */
  eraseAt(pageId: string, hit: PaintAction | null): boolean {
    if (!hit || !isErasable(hit)) return false;
    this.change(pageId, (actions) => actions.filter((a) => a.id !== hit.id));
    return true;
  }

  /* ---------- Typing ---------- */

  startTyping(typing: Omit<Typing, 'value' | 'actionId'> & Partial<Typing>): void {
    this.finishTyping();
    this.set({ pageId: typing.pageId, tool: 'none', selected: [], typing: { value: '', actionId: null, ...typing } });
  }

  editText(pageId: string, action: TextAction, maxWidth: number): void {
    this.finishTyping();
    const { fontSize, bold, italic, underline, strikethrough, align, bgFill, color } = action;
    this.set({
      pageId,
      tool: 'none',
      selected: [],
      color,
      text: { fontSize, bold, italic, underline, strikethrough, align, bgFill },
      typing: { pageId, actionId: action.id, x: action.x, y: action.y, value: action.text, maxWidth, lineStep: action.lineStep },
    });
  }

  type(value: string): void {
    if (this.state.typing) this.set({ typing: { ...this.state.typing, value } });
  }

  readonly cancelTyping = (): void => this.set({ typing: null });

  /** Puts the typed text on the page. Returns null when nothing was typed. */
  readonly finishTyping = (): Written | null => {
    const { typing, text, color, size } = this.state;
    if (!typing) return null;
    const before = this.page(typing.pageId).actions.find((a): a is TextAction => a.id === typing.actionId && a.kind === 'text');
    const value = typing.value.trimEnd();
    if (!value.trim()) {
      if (before) this.change(typing.pageId, (actions) => actions.filter((a) => a.id !== before.id), { typing: null });
      else this.set({ typing: null });
      return null;
    }
    const action: TextAction = {
      ...before,
      ...text,
      id: before?.id ?? makeActionId(),
      kind: 'text',
      color,
      size: before?.size ?? size,
      x: typing.x,
      y: typing.y,
      lineStep: typing.lineStep,
      text: wrapText(value, text, typing.maxWidth),
    };
    if (before && JSON.stringify(before) === JSON.stringify(action)) this.set({ typing: null });
    else
      this.change(typing.pageId, (actions) => (before ? actions.map((a) => (a.id === before.id ? action : a)) : [...actions, action]), {
        typing: null,
      });
    return this.flow({ pageId: typing.pageId, text: action });
  };
}

/** Reads one value of the drawing. The component renders again only when that value changes. */
export function useDraw<T>(store: DrawStore, pick: (state: DrawState) => T): T {
  return useSyncExternalStore(store.subscribe, () => pick(store.get()));
}
