import { ownTouch } from '../app/ownTouch';
import { loadBadge } from '../game/badges';
import { rankAt } from '../game/ranks';
import { Camera } from './Camera';
import { journeyOf, LastLook, lookOfNow } from './journey';
import { Spot, SUN } from './layout';
import type { Look } from './looks';
import { DAWN_MS, Painter, Scene } from './Painter';
import { pick, Target } from './pick';
import { Cluster, Sky, Star, starOf } from './sky';
import { seatOf, tallAt, Traveller } from './Traveller';

interface TelescopeEvents {
  /** The mouse is over something else now. */
  onHover: (target: Target | null) => void;
  /** A click, or a tap with a finger. */
  onChoose: (target: Target, byFinger: boolean) => void;
  onSun: () => void;
  /** Taara sits on another star now. */
  onTravelled: (playlistId: string, look: Required<LastLook>) => void;
  /** Where the lecture stands on the screen that has a card at its side. Called with every picture. */
  onPlace: (at: Spot, radius: number) => void;
}

const TAP_REACH = 17;
const MOUSE_REACH = 3;
const FLASH_MS = 1500;
const LIGHT_MS = 420;
const REST_MS = 1500;
/** While only the stars twinkle, fewer pictures are enough. That saves the battery. */
const CALM_MS = 1000 / 32;

/** The canvas with the sky: it paints, and turns fingers, mouse and keys into looking around. */
export class Telescope {
  readonly camera = new Camera();
  private readonly painter: Painter;
  private scene: Scene = {
    sky: { clusters: [], bounds: { left: -1, top: -1, right: 1, bottom: 1 } },
    rating: null,
    badge: null,
    activeVideoId: '',
    hovered: null,
    found: null,
    spot: null,
    traveller: null,
    flashes: new Map(),
    age: 0,
    isStill: false,
    head: 0,
    side: 0,
  };
  private opened = 0;
  private drawnAt = 0;
  private lastFrame = 0;
  private isStale = true;
  private request = 0;
  private ratio = 1;
  private readonly fingers = new Map<number, Spot>();
  private press: { at: Spot; isMoved: boolean; isFinger: boolean; trail: { x: number; y: number; time: number }[] } | null = null;
  private mouse: Spot | null = null;
  private target: Target | null = null;
  /** The star with a card. It is the one under the mouse, or a chosen one. */
  private carded: Star | null = null;
  private light: { star: Star; since: number; isClosing: boolean } | null = null;
  private burning = new Map<string, number>();
  /** The view goes with the traveller, until somebody takes the sky into the own hand. */
  private isFollowing = false;
  private restedMs = 0;
  private readonly watcher: ResizeObserver;
  private readonly stop = new AbortController();

  constructor(
    private readonly canvas: HTMLCanvasElement,
    look: Look,
    private readonly events: TelescopeEvents
  ) {
    this.painter = new Painter(canvas.getContext('2d', { alpha: false })!, look);
    this.opened = performance.now();
    this.watcher = new ResizeObserver(() => this.resize());
    this.watcher.observe(canvas);
    this.resize();
    this.listen();
    void document.fonts?.ready.then(() => this.touch());
    this.request = requestAnimationFrame(this.frame);
  }

  close(): void {
    cancelAnimationFrame(this.request);
    this.watcher.disconnect();
    this.stop.abort();
  }

  /* ---------- What is seen ---------- */

  setLook(look: Look): void {
    this.painter.setLook(look);
    this.touch();
  }
  set(change: Partial<Pick<Scene, 'rating' | 'activeVideoId' | 'found' | 'isStill'>>): void {
    this.scene = { ...this.scene, ...change };
    this.touch();
  }
  setRating(rating: number | null): void {
    this.set({ rating });
    if (rating === null) return;
    const { id } = rankAt(rating);
    void loadBadge(id).then((badge) => {
      if (this.scene.rating === null || rankAt(this.scene.rating).id !== id) return;
      this.scene = { ...this.scene, badge };
      this.touch();
    });
  }
  setSky(sky: Sky): void {
    this.scene = { ...this.scene, sky };
    // The stars are new ones: find those again that we look at
    const again = (star: Star) => starOf(sky, star.video.id);
    this.carded = this.carded && again(this.carded);
    const lit = this.light && again(this.light.star);
    this.light = this.light && lit ? { ...this.light, star: lit } : null;
    this.look();
    this.touch();
  }
  /** What the search at the top and the buttons on the right cover. */
  setCover(head: number, side: number): void {
    this.scene = { ...this.scene, head, side };
    this.touch();
  }
  /** Draw the next picture, although nothing moves. */
  touch(): void {
    this.isStale = true;
  }

  /** The star that the card belongs to. */
  setCarded(star: Star | null): void {
    this.carded = star;
    this.touch();
  }
  /** Shows one lecture in the light, or turns the light off. */
  setLight(star: Star | null): void {
    if (star) this.light = { star, since: performance.now(), isClosing: false };
    else if (this.light && !this.light.isClosing) this.light = { ...this.light, since: performance.now(), isClosing: true };
    this.touch();
  }
  /**
   * Taara lives in one playlist. After finished lectures she runs over their stars to her new place, and the view goes with her.
   * Says whether a new run begins. It is never cut off: what has changed in the meantime is looked at when she sits.
   */
  setTraveller(cluster: Cluster | null, currentId: string): boolean {
    const { traveller: old, isStill } = this.scene;
    if (!cluster) {
      this.scene = { ...this.scene, traveller: null };
      return false;
    }
    if (old?.isBusy && old.cluster.playlist.id === cluster.playlist.id && old.cluster.stars.length === cluster.stars.length) {
      old.cluster = cluster;
      return false;
    }
    const { lastSeenStarId, lastSeenDone } = cluster.playlist;
    const journey = journeyOf(cluster.stars, currentId, cluster.playlist);
    const look = lookOfNow(cluster.stars, journey.path[journey.path.length - 1]);
    const isKnown = look.lastSeenStarId === lastSeenStarId && look.lastSeenDone === lastSeenDone;
    // Nothing new: she goes on sitting there
    if (isKnown && old?.cluster.playlist.id === cluster.playlist.id && old.home.video.id === look.lastSeenStarId) {
      old.cluster = cluster;
      return false;
    }
    const traveller = new Traveller(cluster, journey, () => !isKnown && this.events.onTravelled(cluster.playlist.id, look));
    this.scene = { ...this.scene, traveller };
    this.touch();
    if (isStill) traveller.finish();
    return !isStill && !traveller.isResting;
  }
  /** Flies to Taara and stays with her. */
  followTraveller(ms?: number): void {
    const { traveller } = this.scene;
    if (!traveller) return;
    this.isFollowing = false;
    this.fly({ ...this.viewOf(traveller), zoom: Math.min(1.75, Math.max(1.35, this.camera.width / 620)) }, ms);
    this.isFollowing = true;
    this.restedMs = 0;
  }
  private viewOf(traveller: Traveller): Spot {
    const { x, y } = traveller.now;
    return { x, y: y - this.scene.head / 2 / this.camera.view.zoom - 24 };
  }

  /** These lectures flare up after some time. */
  ignite(videoIds: readonly string[], afterMs: number): void {
    const now = performance.now();
    this.burning = new Map(videoIds.map((id, i) => [id, now + afterMs + i * 260]));
  }

  private withHead({ left, top, right, bottom }: Sky['bounds'], most?: number) {
    const view = this.camera.fit({ left, top, right, bottom }, 0.9 * (1 - this.scene.head / this.camera.height), most);
    return { ...view, y: view.y - this.scene.head / 2 / view.zoom };
  }
  showAll(ms?: number): void {
    this.fly(this.withHead(this.scene.sky.bounds, 1.15), ms);
  }
  showCluster({ x, y, radius }: Cluster, ms?: number): void {
    const room = radius + 60;
    this.fly(this.withHead({ left: x - room, right: x + room, top: y - room - 30, bottom: y + room }, 1.9), ms);
  }
  showStar({ x, y }: Star, ms?: number): void {
    const zoom = Math.max(1.7, this.camera.view.zoom);
    this.fly({ x, y: y - this.scene.head / 2 / zoom, zoom }, ms);
  }
  /** Comes nearer to the whole sky from far away. */
  arrive(): void {
    const whole = this.withHead(this.scene.sky.bounds, 1.15);
    this.camera.view = { ...whole, zoom: whole.zoom * 0.55 };
    this.fly(whole, 1150);
  }
  zoom(factor: number): void {
    this.isFollowing = false;
    this.camera.zoomSoftly(factor, { x: this.camera.width / 2, y: (this.camera.height + this.scene.head) / 2 });
  }
  move(x: number, y: number): void {
    this.isFollowing = false;
    this.camera.glide(x, y);
  }
  private fly(to: Parameters<Camera['fly']>[0], ms?: number): void {
    this.isFollowing = false;
    this.camera.fly(to, performance.now(), this.scene.isStill ? 0 : ms);
    this.touch();
  }

  /* ---------- Pictures ---------- */

  private resize(): void {
    const { clientWidth, clientHeight } = this.canvas;
    // More than two points for a pixel cost a lot, and nobody sees them
    this.ratio = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.max(1, Math.round(clientWidth * this.ratio));
    this.canvas.height = Math.max(1, Math.round(clientHeight * this.ratio));
    this.camera.resize(clientWidth, clientHeight);
    this.touch();
  }

  private readonly frame = (now: number): void => {
    this.request = requestAnimationFrame(this.frame);
    const ms = Math.min(60, now - this.lastFrame);
    this.lastFrame = now;
    const isRunning = this.travel(ms);
    const isMoved = this.camera.tick(now, ms) || isRunning;
    if (isMoved) this.look();
    const { isStill } = this.scene;
    const isBusy = isMoved || this.isStale || this.light !== null || this.burning.size > 0 || now - this.opened < DAWN_MS + 100;
    if (!isBusy && (isStill || now - this.drawnAt < CALM_MS)) return;
    this.isStale = false;
    this.drawnAt = now;
    this.scene = { ...this.scene, hovered: this.hovered(), age: now - this.opened, spot: this.spot(now), flashes: this.flashes(now) };
    this.painter.draw(this.camera, this.scene, this.ratio);
    if (this.carded) this.events.onPlace(this.camera.toScreen(this.carded), this.carded.radius * this.camera.view.zoom);
  };

  /** One step in the life of Taara. She waits until the view has found her. Says whether she is on her way. */
  private travel(ms: number): boolean {
    const { traveller, isStill } = this.scene;
    if (!traveller || isStill || (this.isFollowing && this.camera.isFlying)) return false;
    traveller.tick(ms);
    if (!this.isFollowing) return traveller.isBusy;
    if (traveller.isBusy) {
      this.camera.follow(this.viewOf(traveller), ms);
      return true;
    }
    // She sits. After a moment the whole playlist comes into view, with all its new light
    this.restedMs += ms;
    if (this.restedMs > REST_MS) this.showCluster(traveller.cluster, 1300);
    return false;
  }

  private hovered(): Star | Cluster | null {
    if (!this.target) return null;
    return this.target.kind === 'cluster' ? this.target.cluster : this.target.star;
  }
  private spot(now: number): Scene['spot'] {
    if (!this.light) return null;
    const { star, since, isClosing } = this.light;
    const t = this.scene.isStill ? 1 : Math.min(1, Math.max(0, now - since) / LIGHT_MS);
    if (isClosing && t >= 1) {
      this.light = null;
      return null;
    }
    const open = 1 - (1 - t) ** 3;
    return { star, open: isClosing ? 1 - open : open };
  }
  private flashes(now: number): Scene['flashes'] {
    if (this.burning.size === 0) return this.scene.flashes.size === 0 ? this.scene.flashes : new Map();
    const flashes = new Map([...this.burning].map(([id, from]) => [id, this.scene.isStill ? 1 : Math.min(1, Math.max(0, (now - from) / FLASH_MS))]));
    if ([...flashes.values()].every((t) => t >= 1)) this.burning = new Map();
    return flashes;
  }

  /* ---------- Mouse, fingers and keys ---------- */

  private get seconds(): number {
    return this.scene.isStill ? 0 : (this.lastFrame - this.opened) / 1000;
  }
  private at(event: MouseEvent): Spot {
    const box = this.canvas.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  }
  private find = (at: Spot, reach: number): Target | null => {
    const { traveller, sky } = this.scene;
    const found = pick(at, this.camera, sky, this.painter, this.seconds, reach);
    if (!traveller || traveller.isBusy || found?.kind === 'moon') return found;
    // Taara sits on a star: a click on her goes on with this lecture
    const tall = tallAt(this.camera.view.zoom);
    const seat = this.camera.toScreen({ x: traveller.home.x, y: traveller.home.y - seatOf(traveller.home) });
    const isOnHer = Math.abs(at.x - seat.x) < tall * 0.34 + reach && at.y < seat.y + reach && at.y > seat.y - tall * 0.8 - reach;
    return isOnHer ? { kind: 'star', star: traveller.home } : found;
  };
  private isOnSun(at: Spot): boolean {
    const { x, y } = this.camera.toSky(at);
    return Math.hypot(x, y) < SUN;
  }

  /** What is under the mouse now? */
  private look(): void {
    const target = this.mouse && !this.press?.isMoved ? this.find(this.mouse, MOUSE_REACH) : null;
    const isOnSun = !target && this.mouse !== null && this.isOnSun(this.mouse);
    this.canvas.style.cursor = this.press?.isMoved ? 'grabbing' : target || isOnSun ? 'var(--hand)' : 'grab';
    if (isSame(target, this.target)) return;
    this.target = target;
    this.touch();
    this.events.onHover(target);
  }

  private choose(at: Spot, byFinger: boolean): void {
    const target = this.find(at, byFinger ? TAP_REACH : MOUSE_REACH);
    if (!target) {
      if (this.isOnSun(at)) this.events.onSun();
      else if (byFinger) this.events.onHover(null);
      return;
    }
    this.events.onChoose(target, byFinger);
  }

  private listen(): void {
    const { canvas, camera, fingers } = this;
    const { signal } = this.stop;
    const on = <K extends keyof HTMLElementEventMap>(name: K, run: (event: HTMLElementEventMap[K]) => void, passive = true) =>
      canvas.addEventListener(name, run, { signal, passive });
    signal.addEventListener('abort', ownTouch(canvas));

    on('pointerdown', (event) => {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      canvas.setPointerCapture(event.pointerId);
      const at = this.at(event);
      fingers.set(event.pointerId, at);
      camera.stop();
      this.isFollowing = false;
      if (fingers.size === 1) this.press = { at, isMoved: false, isFinger: event.pointerType !== 'mouse', trail: [] };
      // Two fingers never tap on something
      else if (this.press) this.press.isMoved = true;
    });

    on('pointermove', (event) => {
      const at = this.at(event);
      if (event.pointerType === 'mouse') this.mouse = at;
      const before = fingers.get(event.pointerId);
      const { press } = this;
      if (!before || !press) {
        this.look();
        return;
      }
      if (fingers.size === 1) {
        if (!press.isMoved && Math.hypot(at.x - press.at.x, at.y - press.at.y) < (press.isFinger ? 9 : 4)) return;
        press.isMoved = true;
        camera.pan(at.x - before.x, at.y - before.y);
        press.trail.push({ ...at, time: event.timeStamp });
        if (press.trail.length > 6) press.trail.shift();
        this.look();
      } else {
        const [a, b] = [...fingers.values()];
        const other = [...fingers].find(([id]) => id !== event.pointerId)![1];
        const wide = Math.max(12, Math.hypot(a.x - b.x, a.y - b.y));
        const middle = { x: (at.x + other.x) / 2, y: (at.y + other.y) / 2 };
        camera.pan((at.x - before.x) / 2, (at.y - before.y) / 2);
        camera.zoomBy(Math.max(12, Math.hypot(at.x - other.x, at.y - other.y)) / wide, middle);
      }
      fingers.set(event.pointerId, at);
      this.touch();
    });

    const up = (event: PointerEvent, isLost: boolean) => {
      if (!fingers.delete(event.pointerId) || fingers.size > 0) return;
      const { press } = this;
      this.press = null;
      if (!press || isLost) return;
      if (!press.isMoved) this.choose(this.at(event), press.isFinger);
      else {
        // The sky glides on after a pull
        const first = press.trail.find(({ time }) => event.timeStamp - time < 90);
        const last = press.trail[press.trail.length - 1];
        if (!this.scene.isStill && first && last && last.time - first.time > 8) {
          const ms = last.time - first.time;
          camera.glide((last.x - first.x) / ms, (last.y - first.y) / ms);
        }
      }
      this.look();
    };
    on('pointerup', (event) => up(event, false));
    on('pointercancel', (event) => up(event, true));
    on('pointerleave', (event) => {
      if (event.pointerType !== 'mouse' || fingers.size > 0) return;
      this.mouse = null;
      this.look();
    });

    on('dblclick', (event) => {
      const at = this.at(event);
      if (!this.find(at, MOUSE_REACH) && !this.isOnSun(at)) camera.zoomSoftly(2, at);
    });
    on(
      'wheel',
      (event) => {
        event.preventDefault();
        this.isFollowing = false;
        const lines = event.deltaMode === 1 ? 33 : event.deltaMode === 2 ? 400 : 1;
        // Two fingers on a touchpad come as Ctrl and the wheel, in small steps
        const step = event.deltaY * lines * (event.ctrlKey ? 0.011 : 0.0021);
        const factor = Math.exp(-Math.max(-0.6, Math.min(0.6, step)));
        if (event.ctrlKey || this.scene.isStill) camera.zoomBy(factor, this.at(event));
        else camera.zoomSoftly(factor, this.at(event));
        this.look();
        this.touch();
      },
      false
    );
  }
}

function isSame(a: Target | null, b: Target | null): boolean {
  if (!a || !b || a.kind !== b.kind) return a === b;
  if (a.kind === 'cluster') return a.cluster === (b as typeof a).cluster;
  if (a.kind === 'star') return a.star === (b as typeof a).star;
  return a.moon === (b as typeof a).moon;
}
