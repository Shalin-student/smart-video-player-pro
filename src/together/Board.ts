import type { InkPoint, PaintAction } from '../lib/pauseCanvas';
import type { Message } from './wire';

/** What one friend has drawn on the paused picture. */
export interface FriendInk {
  finished: PaintAction[];
  /** What he draws or moves right now. While it moves, the finished one with the same id is not shown. */
  live: PaintAction[];
  cursor: InkPoint | null;
  cursorAt: number;
}
export type InkMessage = Extract<Message, { t: 'ink' | 'live' | 'cursor' }>;

const LIVE_MS = 40;
const CURSOR_MS = 50;
const isLine = (action: PaintAction) => action.kind === 'pen' || action.kind === 'highlighter' || action.kind === 'eraser';

/** Adds, changes and removes things in a drawing. What is new comes on top. */
export function applyInk(old: PaintAction[], add: PaintAction[], remove: string[]): PaintAction[] {
  const fresh = new Map(add.map((action) => [action.id, action]));
  const kept = old.filter((action) => !remove.includes(action.id) || fresh.has(action.id)).map((action) => fresh.get(action.id) ?? action);
  const there = new Set(kept.map(({ id }) => id));
  return [...kept, ...add.filter(({ id }) => !there.has(id))];
}

/** The difference between two states of a drawing, as short as possible. Null when nothing has changed. */
export function inkBetween(old: PaintAction[], now: PaintAction[]): { add: PaintAction[]; remove: string[]; isAll?: boolean } | null {
  if (old === now) return null;
  const before = new Map(old.map((action) => [action.id, action]));
  const ids = new Set(now.map(({ id }) => id));
  const add = now.filter((action) => before.get(action.id) !== action);
  const remove = old.filter(({ id }) => !ids.has(id)).map(({ id }) => id);
  if (add.length === 0 && remove.length === 0 && old.length === now.length && old.every((action, i) => action.id === now[i].id)) return null;
  // After an undo, something can come back into the middle
  const after = applyInk(old, add, remove);
  return after.every((action, i) => action === now[i]) ? { add, remove } : { add: now, remove: [], isAll: true };
}

/**
 * Drawing together. Everybody has a layer of his own on the picture: nobody can rub out what another one has written, and nothing has to
 * be merged. The layers are kept here, outside of React, because a line comes in 25 parts per second.
 */
export class Board {
  readonly friends = new Map<string, FriendInk>();
  private readonly listeners = new Set<(from: string | null) => void>();
  private mine: PaintAction[] = [];
  private live: { id: string; count: number } | null = null;
  private livePending: PaintAction[] | null = null;
  private liveTimer = 0;
  private liveAt = -Infinity;
  private cursorAt = -Infinity;

  constructor(private readonly send: (message: InkMessage, isQuick: boolean) => void) {}

  /** `from` says whose layer has changed. Null: all of them. */
  subscribe(listener: (from: string | null) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
  readonly watch = (listener: () => void) => this.subscribe(listener);
  /** A friend draws right now, or has drawn on this picture. */
  get isUsed(): boolean {
    for (const { finished, live } of this.friends.values()) if (finished.length > 0 || live.length > 0) return true;
    return false;
  }
  private changed(from: string | null): void {
    this.listeners.forEach((listener) => listener(from));
  }

  /* ---------- From others ---------- */

  private of(from: string): FriendInk {
    let ink = this.friends.get(from);
    if (!ink) this.friends.set(from, (ink = { finished: [], live: [], cursor: null, cursorAt: 0 }));
    return ink;
  }
  receive(from: string, message: InkMessage): void {
    const ink = this.of(from);
    if (message.t === 'ink') {
      ink.finished = message.isAll ? message.add : applyInk(ink.finished, message.add, message.remove);
      const done = new Set(message.add.map(({ id }) => id));
      ink.live = ink.live.filter(({ id }) => !done.has(id));
    } else if (message.t === 'cursor') {
      ink.cursor = { x: message.x, y: message.y };
      ink.cursorAt = performance.now();
    } else if (!message.live) ink.live = [];
    else {
      const { actions, from: start } = message.live;
      const [now] = ink.live;
      const [next] = actions;
      if (start !== undefined && next && isLine(next) && 'points' in next) {
        // The next part of a line. The parts stand where they belong, also when one comes twice
        const old = now && now.id === next.id && 'points' in now ? now.points : [];
        ink.live = [{ ...next, points: [...old.slice(0, start), ...next.points] }];
        const { x, y } = next.points[next.points.length - 1] ?? { x: 0, y: 0 };
        ink.cursor = { x, y };
        ink.cursorAt = performance.now();
      } else ink.live = actions;
    }
    this.changed(from);
  }
  forget(from: string): void {
    if (this.friends.delete(from)) this.changed(null);
  }
  /** The lecture goes on: the picture is clean again. */
  clear(): void {
    if ([...this.friends.values()].every(({ finished, live }) => finished.length === 0 && live.length === 0)) return;
    for (const ink of this.friends.values()) Object.assign(ink, { finished: [], live: [] });
    this.changed(null);
  }
  /** What friends have drawn, for a picture that is saved here. Everybody has his own layer. */
  layers(): PaintAction[][] {
    return [...this.friends.values()].map(({ finished }) => finished).filter((actions) => actions.length > 0);
  }

  /* ---------- From here ---------- */

  share(actions: PaintAction[]): void {
    const change = inkBetween(this.mine, actions);
    this.mine = actions;
    if (change) this.send({ t: 'ink', from: '', ...change }, false);
  }
  /** Everything of this device at once, for somebody who has just come. */
  whole(): PaintAction[] {
    return this.mine;
  }

  /** What is being drawn or moved. Null: it is done, or dropped. */
  shareLive(actions: PaintAction[] | null): void {
    if (actions === null) {
      window.clearTimeout(this.liveTimer);
      this.liveTimer = 0;
      this.livePending = null;
      if (!this.live) return;
      this.live = null;
      this.send({ t: 'live', from: '', live: null }, false);
      return;
    }
    this.livePending = actions;
    const wait = this.liveAt + LIVE_MS - performance.now();
    if (wait <= 0) this.sendLive();
    else this.liveTimer ||= window.setTimeout(() => this.sendLive(), wait);
  }
  private sendLive(): void {
    window.clearTimeout(this.liveTimer);
    this.liveTimer = 0;
    this.liveAt = performance.now();
    const actions = this.livePending;
    if (!actions || actions.length === 0) return;
    const [first] = actions;
    if (actions.length === 1 && isLine(first) && 'points' in first && !this.isMoved(first)) {
      const known = this.live?.id === first.id ? this.live.count : 0;
      if (first.points.length === known) return;
      this.live = { id: first.id, count: first.points.length };
      this.send({ t: 'live', from: '', live: { actions: [{ ...first, points: first.points.slice(known) }], from: known } }, false);
      return;
    }
    this.live = { id: first.id, count: 0 };
    // The next one replaces it, so a lost one does not matter. Pictures would be too large for that
    if (actions.every((action) => action.kind !== 'image')) this.send({ t: 'live', from: '', live: { actions } }, true);
  }
  /** It is on the page already, so it is not being drawn but moved. */
  private isMoved(action: PaintAction): boolean {
    return this.mine.some(({ id }) => id === action.id);
  }

  shareCursor({ x, y }: InkPoint): void {
    const now = performance.now();
    if (now - this.cursorAt < CURSOR_MS) return;
    this.cursorAt = now;
    this.send({ t: 'cursor', from: '', x, y }, true);
  }

  close(): void {
    window.clearTimeout(this.liveTimer);
    this.listeners.clear();
    this.friends.clear();
  }
}
