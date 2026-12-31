import React, { RefObject, useEffect, useRef } from 'react';
import { LiveLayer } from '../draw/LiveLayer';
import { drawActionOnContext, PaintAction } from '../lib/pauseCanvas';
import '../styles/together.css';
import { FRAME_W } from '../player/studio/shot';
import { useFrame } from '../player/useFrame';
import { colorOf } from './colors';
import type { AnyRoom } from './Room';
import { useRoomPart } from './useRoom';
import type { Member } from './wire';

interface FriendsInkProps {
  room: AnyRoom;
  picture: RefObject<HTMLElement | null>;
  video: RefObject<HTMLVideoElement | null>;
  playing: boolean;
}

/** A pointer that has not moved for so long goes away. */
const POINTER_MS = 5000;

/** The layer of one friend: what is finished, what he draws right now, and his pointer. Painted by hand, because it changes 25 times a second. */
class FriendLayer {
  private readonly box = document.createElement('div');
  private readonly base = document.createElement('canvas');
  private readonly top = document.createElement('canvas');
  private readonly pointer = document.createElement('div');
  private readonly live: LiveLayer;
  private painted: PaintAction[] = [];
  private isWhole = true;
  private timer = 0;

  constructor(
    place: HTMLElement,
    private readonly width: number,
    private readonly height: number,
    private readonly scale: number,
    member: Member | undefined
  ) {
    this.box.className = 'friend-ink';
    this.base.width = Math.round(width * scale);
    this.base.height = Math.round(height * scale);
    this.pointer.className = 'friend-pointer';
    this.pointer.hidden = true;
    this.name(member);
    this.box.append(this.base, this.top, this.pointer);
    place.append(this.box);
    this.live = new LiveLayer(this.top, width, height);
    this.live.scale = scale;
    this.top.width = 0;
  }
  name(member: Member | undefined): void {
    this.pointer.textContent = member?.name ?? '';
    this.pointer.style.setProperty('--friend', colorOf(member?.color));
  }
  remove(): void {
    window.clearTimeout(this.timer);
    this.box.remove();
  }

  paint(finished: PaintAction[], live: PaintAction[], cursor: { x: number; y: number } | null, cursorAt: number): void {
    // An eraser rubs on what is finished, so it cannot have a layer of its own
    const rubs = live.some(({ kind }) => kind === 'eraser');
    const moving = new Set(live.map(({ id }) => id));
    const shown = [...finished.filter(({ id }) => !moving.has(id)), ...(rubs ? live : [])];
    const isMore = this.isWhole && !rubs && shown.length >= this.painted.length && this.painted.every((action, i) => action === shown[i]);
    const ctx = this.base.getContext('2d')!;
    if (!isMore) ctx.clearRect(0, 0, this.base.width, this.base.height);
    for (const action of isMore ? shown.slice(this.painted.length) : shown) drawActionOnContext(ctx, action, this.scale, this.scale, false);
    this.painted = shown;
    this.isWhole = !rubs;
    if (live.length > 0 && !rubs) this.live.show(live, false);
    else this.live.clear();

    const left = cursor ? cursorAt + POINTER_MS - performance.now() : 0;
    this.pointer.hidden = left <= 0;
    if (!cursor || left <= 0) return;
    this.pointer.style.left = `${(cursor.x / this.width) * 100}%`;
    this.pointer.style.top = `${(cursor.y / this.height) * 100}%`;
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => (this.pointer.hidden = true), left);
  }
}

/** What friends draw and point at, on the picture of the lecture. It lies in the picture, so it is always at the right place. */
export const FriendsInk: React.FC<FriendsInkProps> = ({ room, picture, video, playing }) => {
  const { board } = room;
  const members = useRoomPart(room, (view) => view.members)!;
  const place = useRef<HTMLDivElement | null>(null);
  const frame = useFrame(picture, video, true);
  const latest = useRef(members);
  latest.current = members;
  const layers = useRef(new Map<string, FriendLayer>());
  const width = frame?.width ?? 0;
  const height = frame ? Math.round(FRAME_W / frame.aspect) : 0;

  useEffect(() => {
    const el = place.current;
    if (!el || width === 0) return;
    const all = layers.current;
    const scale = Math.min(1.6, (width * Math.min(2, window.devicePixelRatio)) / FRAME_W);
    const waiting = new Set<string>();
    let request = 0;
    const paint = () => {
      request = 0;
      for (const id of waiting) {
        const ink = board.friends.get(id);
        let layer = all.get(id);
        if (!ink) {
          layer?.remove();
          all.delete(id);
          continue;
        }
        if (!layer)
          all.set(
            id,
            (layer = new FriendLayer(
              el,
              FRAME_W,
              height,
              scale,
              latest.current.find((member) => member.id === id)
            ))
          );
        layer.paint(ink.finished, ink.live, ink.cursor, ink.cursorAt);
      }
      waiting.clear();
    };
    const look = (from: string | null) => {
      for (const id of from === null ? [...board.friends.keys(), ...all.keys()] : [from]) waiting.add(id);
      request ||= requestAnimationFrame(paint);
    };
    look(null);
    const stop = board.subscribe(look);
    return () => {
      stop();
      cancelAnimationFrame(request);
      all.forEach((layer) => layer.remove());
      all.clear();
    };
  }, [board, width, height]);
  useEffect(() => {
    layers.current.forEach((layer, id) => layer.name(members.find((member) => member.id === id)));
  }, [members]);

  if (!frame) return null;
  return (
    <div
      ref={place}
      className={`friends-ink ${playing ? 'is-playing' : ''}`}
      style={{ left: frame.left, top: frame.top, width: frame.width, height: frame.height }}
      aria-hidden="true"
    />
  );
};
