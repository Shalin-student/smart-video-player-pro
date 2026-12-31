import { star as starPath } from '../game/art';
import { rankAt } from '../game/ranks';
import { Camera } from './Camera';
import { Spot, STAR, SUN } from './layout';
import type { Look } from './looks';
import { Cluster, moonPlaces, MOST_MOONS, Sky, Star, StarState } from './sky';
import { drawTaara, flairOf } from './taara';
import { tallAt, Traveller } from './Traveller';

const HEAD = `'Bricolage', 'Nirmala UI', 'Noto Sans Devanagari', 'Noto Sans Gujarati', system-ui, sans-serif`;
const NUM = `'JetBrains', ui-monospace, Consolas, monospace`;
const TURN = 2 * Math.PI;
/** Below this size (in pixels) a star is only a dot. */
const DOT = 1.8;
const NUMBERS_FROM = 8.5;
const MOONS_FROM = 6.5;
/** Sparks and paper around Taara do not get smaller than this. */
const SMALLEST_SPARK = 0.62;
/** How long the sky needs to light up when it is opened. */
export const DAWN_MS = 1500;

export interface Scene {
  sky: Sky;
  rating: number | null;
  /** The badge of the rank. */
  badge: CanvasImageSource | null;
  activeVideoId: string;
  hovered: Star | Cluster | null;
  /** What the search has found, or null without a search. */
  found: { stars: ReadonlySet<Star>; clusters: ReadonlySet<Cluster> } | null;
  /** The lecture in the light of the telescope, and how far its light has opened, from 0 to 1. */
  spot: { star: Star; open: number } | null;
  /** Taara, who sits on the open lecture. */
  traveller: Traveller | null;
  /** Lectures that were finished since the last look. The number says how far their flash is, from 0 to 1. */
  flashes: ReadonlyMap<string, number>;
  /** Milliseconds since the sky was opened. */
  age: number;
  isStill: boolean;
  /** How much is covered by the search at the top, and by the buttons on the right, in pixels. */
  head: number;
  side: number;
}

interface Words {
  text: string;
  font: string;
}
interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

const clamp = (value: number, least = 0, most = 1) => Math.max(least, Math.min(most, value));
const popped = (t: number) => (t >= 1 ? 1 : 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2);
const SIDES = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
] as const;
/** A number from 0 to 1 that looks like chance, but is always the same. */
const hash = (n: number) => Math.abs(Math.sin(n * 127.1 + 311.7) * 43758.5453) % 1;
/** The same colour, but with nothing of it left. A black one would leave a dirty edge. */
const faded = (color: string) => (color[0] === '#' ? `${color.slice(0, 7)}00` : color.replace(/[\d.]+\)$/, '0)'));
const isLit = (state: StarState) => state === 'done' || state === 'earned';

/** Paints the sky on a canvas. A star is painted once for each size and then only copied, so thousands of them are fast. */
export class Painter {
  private readonly sprites = new Map<string, HTMLCanvasElement>();
  /** Where the names stand now, so that they can be clicked. */
  labels: { cluster: Cluster; box: Box; parts: Words[]; size: number }[] = [];
  private ratio = 1;

  constructor(
    private readonly context: CanvasRenderingContext2D,
    private look: Look
  ) {}

  setLook(look: Look): void {
    this.look = look;
    this.sprites.clear();
  }

  draw(camera: Camera, scene: Scene, ratio: number): void {
    if (ratio !== this.ratio) this.sprites.clear();
    this.ratio = ratio;
    const { context, look } = this;
    const { width, height } = camera;
    const seconds = scene.isStill ? 0 : scene.age / 1000;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.globalAlpha = 1;
    context.fillStyle = look.space;
    context.fillRect(0, 0, width, height);
    this.dust(camera);

    const from = camera.toSky({ x: 0, y: 0 });
    const to = camera.toSky({ x: width, y: height });
    const isSeen = ({ x, y }: Spot, r: number) => x + r > from.x && x - r < to.x && y + r > from.y && y - r < to.y;
    const seen = scene.sky.clusters.filter((cluster) => isSeen(cluster, cluster.radius + 90));

    context.lineJoin = 'round';
    context.lineCap = 'round';
    for (const cluster of scene.sky.clusters) this.branch(camera, cluster);
    const playlists = (some: readonly Cluster[]) => {
      for (const cluster of some) this.cloud(camera, cluster, scene);
      for (const cluster of some)
        for (const star of cluster.stars) if (star.state === 'earned' && isSeen(star, 60)) this.shine(camera, cluster, star, scene);
      for (const cluster of some) this.way(camera, cluster, scene, seconds);
      for (const cluster of some) for (const star of cluster.stars) if (isSeen(star, 60)) this.star(camera, cluster, star, scene, seconds);
    };
    playlists(seen);
    this.sun(camera, scene, seconds);
    for (const cluster of seen)
      for (const star of cluster.stars) {
        const flash = scene.flashes.get(star.video.id) ?? (scene.traveller?.cluster === cluster ? scene.traveller.flashOf(star.index) : null);
        if (flash && flash < 1) this.flash(camera, star, flash);
      }
    this.names(camera, seen, scene);
    if (scene.traveller && seen.includes(scene.traveller.cluster)) this.traveller(camera, scene, scene.traveller);
    const nameAgain = (isWanted: (cluster: Cluster) => boolean) => {
      for (const { cluster, box, parts, size } of this.labels)
        if (isWanted(cluster)) this.plate(box.x + box.width / 2, box.y + box.height / 2, parts, size);
    };
    const { spot, found } = scene;
    if (spot) {
      this.spotlight(camera, spot.star, spot.open);
      nameAgain((cluster) => cluster.stars[spot.star.index] === spot.star);
    }
    if (!found) return;
    // It gets dark, and only what was found shines through
    context.fillStyle = look.shade;
    context.fillRect(0, 0, width, height);
    playlists(seen.filter((cluster) => found.clusters.has(cluster)));
    nameAgain((cluster) => found.clusters.has(cluster));
    for (const cluster of seen)
      for (const star of cluster.stars)
        if (found.stars.has(star) && isSeen(star, 60)) {
          if (star.state === 'earned') this.shine(camera, cluster, star, scene);
          this.star(camera, cluster, star, scene, seconds);
        }
  }

  /** How bright something is while the sky lights up: the first lectures are lit first. */
  private dawn(scene: Scene, part: number, star?: Star): number {
    const flash = star && scene.flashes.get(star.video.id);
    if (flash !== undefined) return clamp(flash * 2.5);
    const light = star && scene.traveller?.cluster.stars[star.index] === star ? scene.traveller.lightOf(star.index) : null;
    if (light !== null) return light;
    return scene.isStill ? 1 : clamp((scene.age / DAWN_MS - part * 0.7) / 0.3);
  }

  /* ---------- Behind the stars ---------- */

  /** Points far away. They move slower than the stars. */
  private dust(camera: Camera): void {
    const { context, look } = this;
    const step = look.isBold ? 34 : 57;
    const shift = (at: number) => (((-at * camera.view.zoom * 0.32) % step) + step) % step;
    const [left, top] = [shift(camera.view.x), shift(camera.view.y)];
    context.fillStyle = look.dust;
    context.beginPath();
    for (let y = top - step; y < camera.height + step; y += step)
      for (let x = left - step; x < camera.width + step; x += step) {
        const r = look.isBold ? 1.5 : 0.9;
        context.rect(x - r, y - r, 2 * r, 2 * r);
      }
    context.fill();
    // Some of them are nearer, and sparkle
    const area = Math.max(camera.width, camera.height) + 40;
    const near = (at: number, i: number) => ((((hash(i) * area - at * camera.view.zoom * 0.5) % area) + area) % area) - 20;
    context.beginPath();
    for (let i = 0; i < 24; i++) {
      const [x, y] = [near(camera.view.x, i * 2), near(camera.view.y, i * 2 + 1)];
      const r = look.isBold ? 6 + (i % 3) * 3 : 2.5 + (i % 3) * 1.6;
      context.moveTo(x, y - r);
      for (const [dx, dy] of SIDES) context.quadraticCurveTo(x, y, x + dx * r, y + dy * r);
    }
    context.fill();
  }

  /** To the constellation that stands nearer to the sun, like the branch of a tree. */
  private branch(camera: Camera, cluster: Cluster): void {
    const { context, look } = this;
    const { zoom } = camera.view;
    const { from } = cluster;
    const [dx, dy] = [cluster.x - from.x, cluster.y - from.y];
    const far = Math.hypot(dx, dy);
    const on = (share: number, side = 0) => camera.toScreen({ x: from.x + dx * share - dy * side, y: from.y + dy * share + dx * side });
    const a = on(from.radius / far);
    const b = on(1 - cluster.radius / far);
    const bend = on((from.radius + far - cluster.radius) / 2 / far, 0.05);
    const hasStarted = cluster.part > 0;
    const line = (color: string, thick: number) => {
      context.strokeStyle = color;
      context.lineWidth = Math.max(0.8, thick * zoom);
      context.stroke();
    };
    context.beginPath();
    context.moveTo(a.x, a.y);
    context.quadraticCurveTo(bend.x, bend.y, b.x, b.y);
    context.setLineDash(hasStarted ? [] : [10 * zoom, 14 * zoom]);
    if (hasStarted && look.isBold) line(look.line, 13);
    line(hasStarted ? look.wayLit : look.way, hasStarted ? (look.isBold ? 6 : 3) : 4);
    context.setLineDash([]);
  }

  /** A dark cloud, and around it a ring that fills up with the playlist. When all is finished, it shines like a sun. */
  private cloud(camera: Camera, cluster: Cluster, scene: Scene): void {
    const { context, look } = this;
    const { x, y } = camera.toScreen(cluster);
    const r = cluster.radius * camera.view.zoom;
    // What Taara has not lit yet does not count yet
    const dark =
      scene.traveller?.cluster === cluster ? scene.traveller.journey.fresh.reduce((sum, i) => sum + 1 - scene.traveller!.lightOf(i)!, 0) : 0;
    const part = (cluster.part - dark / cluster.stars.length) * this.dawn(scene, 0);
    if (part > 0.9999) this.corona(x, y, r);
    if (look.isBold) context.fillStyle = look.cloud;
    else {
      const light = context.createRadialGradient(x, y, 0, x, y, r);
      light.addColorStop(0, look.cloud);
      light.addColorStop(1, faded(look.cloud));
      context.fillStyle = light;
    }
    context.beginPath();
    context.arc(x, y, r, 0, TURN);
    context.fill();
    const thick = Math.max(1.5, 9 * camera.view.zoom);
    const isChosen = scene.hovered === cluster;
    const ring = (color: string, width: number, share: number) => {
      context.strokeStyle = color;
      context.lineWidth = width;
      context.beginPath();
      context.arc(x, y, r, -TURN / 4, -TURN / 4 + TURN * share);
      context.stroke();
    };
    if (look.isBold) ring(look.line, thick * (isChosen ? 1.5 : 0.55), 1);
    else ring(look.way, Math.max(1, thick * 0.22), 1);
    if (part > 0) {
      if (look.isBold) ring(look.line, thick * 1.9, part);
      ring(look.wayLit, look.isBold ? thick : thick * 0.5, part);
    }
  }

  private corona(x: number, y: number, r: number): void {
    const { context, look } = this;
    if (!look.isBold) {
      const light = context.createRadialGradient(x, y, r * 0.8, x, y, r * 1.3);
      light.addColorStop(0, look.halo);
      light.addColorStop(1, faded(look.halo));
      context.fillStyle = light;
      context.fillRect(x - r * 1.3, y - r * 1.3, r * 2.6, r * 2.6);
      return;
    }
    const points = 40;
    const rays = new Path2D(starPath(x, y, r * 1.085, points, 0.945));
    context.fillStyle = look.wayLit;
    context.fill(rays);
    context.strokeStyle = look.line;
    context.lineWidth = Math.max(1, r * 0.013);
    context.stroke(rays);
  }

  /** The way through a playlist. It is lit between finished lectures, and energy runs along it. */
  private way(camera: Camera, cluster: Cluster, scene: Scene, seconds: number): void {
    const { context, look } = this;
    const { zoom } = camera.view;
    const { stars } = cluster;
    if (stars.length < 2) return;
    context.beginPath();
    stars.forEach((star, i) => {
      const { x, y } = camera.toScreen(star);
      if (i === 0) context.moveTo(x, y);
      else context.lineTo(x, y);
    });
    context.strokeStyle = look.way;
    context.lineWidth = Math.max(0.7, (look.isBold ? 5 : 2.4) * zoom);
    context.stroke();

    context.beginPath();
    let count = 0;
    for (let i = 0; i + 1 < stars.length; i++) {
      if (!isLit(stars[i].state) || stars[i + 1].state === 'dim') continue;
      const run = scene.traveller?.cluster === cluster ? scene.traveller.lineOf(i) : null;
      const both = Math.min(this.dawn(scene, i / stars.length, stars[i]), this.dawn(scene, i / stars.length, stars[i + 1]));
      const share = (run ?? both) * (isLit(stars[i + 1].state) ? 1 : 0.5);
      if (share <= 0) continue;
      const a = camera.toScreen(stars[i]);
      const b = camera.toScreen(stars[i + 1]);
      context.moveTo(a.x, a.y);
      context.lineTo(a.x + (b.x - a.x) * share, a.y + (b.y - a.y) * share);
      count += 1;
    }
    if (count > 0) {
      const line = (color: string, thick: number) => {
        context.strokeStyle = color;
        context.lineWidth = Math.max(1, thick * zoom);
        context.stroke();
      };
      if (look.isBold) line(look.line, 15);
      else {
        context.globalAlpha = 0.28;
        line(look.wayLit, 12);
        context.globalAlpha = 1;
      }
      line(look.wayLit, look.isBold ? 7.5 : 3.4);
      if (zoom > 0.3 && !scene.isStill) {
        context.setLineDash([5 * zoom, 26 * zoom]);
        context.lineDashOffset = -seconds * 34 * zoom;
        line(look.energy, look.isBold ? 3.6 : 2.6);
        context.setLineDash([]);
      }
    }
  }

  /* ---------- Stars ---------- */

  private star(camera: Camera, cluster: Cluster, star: Star, scene: Scene, seconds: number): void {
    const { context, look } = this;
    const { x, y } = camera.toScreen(star);
    const dawn = this.dawn(scene, star.index / cluster.stars.length, star);
    const state: StarState = dawn > 0 ? star.state : 'dim';
    const isHovered = scene.hovered === star;
    const isActive = star.video.id === scene.activeVideoId;
    const beat = state === 'going' ? 1 + 0.09 * Math.sin(seconds * 3 + star.index) : 1;
    const r = star.radius * camera.view.zoom * (state === 'dim' ? 0.86 : popped(dawn)) * beat * (isHovered ? 1.25 : 1);

    if (STAR * camera.view.zoom < DOT) {
      context.fillStyle = look.stars[state];
      const size = state === 'dim' ? 1.4 : 2.6;
      context.fillRect(x - size / 2, y - size / 2, size, size);
      return;
    }
    if (state === 'going' && !scene.isStill) {
      // A soft wave: this lecture waits to be finished
      const wave = (seconds * 0.55 + star.index * 0.13) % 1;
      context.strokeStyle = look.stars.going;
      context.lineWidth = Math.max(1, 3 * camera.view.zoom);
      context.globalAlpha = (1 - wave) * 0.8;
      context.beginPath();
      context.arc(x, y, r * (1.05 + wave * 1.1), 0, TURN);
      context.stroke();
      context.globalAlpha = 1;
    }
    this.stamp(state, x, y, r);
    if (state === 'going' && r > 6) {
      context.strokeStyle = look.isBold ? look.line : look.way;
      context.lineWidth = Math.max(2, r * 0.42);
      const ring = (share: number) => {
        context.beginPath();
        context.arc(x, y, r * 1.38, -TURN / 4, -TURN / 4 + TURN * share);
        context.stroke();
      };
      ring(1);
      context.strokeStyle = look.wayLit;
      context.lineWidth = Math.max(1, r * 0.22);
      ring(Math.max(0.03, star.part));
    }
    if (STAR * camera.view.zoom > NUMBERS_FROM) {
      context.fillStyle = look.isBold ? '#0a0a0a' : state === 'dim' ? look.text : '#0b0d16';
      if (look.isBold && state === 'dim') context.fillStyle = '#ffffff';
      const number = String(star.index + 1);
      // A star has less room in its middle than a round one
      const room = state === 'dim' || state === 'going' ? 0.94 : 0.74;
      context.font = `800 ${Math.round(r * (number.length > 2 ? room * 0.76 : room))}px ${HEAD}`;
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText(number, x, y + r * 0.09);
    }
    if (star.moons.length > 0 && r > MOONS_FROM) this.moons(camera, star, seconds, isHovered);
    if ((isActive && scene.traveller?.home !== star) || scene.found?.stars.has(star))
      this.pointer(x, y - r * (star.moons.length > 0 ? 2.3 : 1.8), seconds, isActive, Math.max(8, r * 0.85));
  }

  /** Rays: this lecture was really watched. The way through the playlist lies over them. */
  private shine(camera: Camera, cluster: Cluster, star: Star, scene: Scene): void {
    const dawn = this.dawn(scene, star.index / cluster.stars.length, star);
    const r = star.radius * camera.view.zoom * popped(dawn) * (scene.hovered === star ? 1.25 : 1);
    if (dawn <= 0 || (this.look.isBold ? r < 6 : r < DOT)) return;
    const { x, y } = camera.toScreen(star);
    this.stamp('rays', x, y, r);
  }

  /** The picture of a star, made once for every size. */
  private stamp(state: StarState | 'rays', x: number, y: number, r: number): void {
    const size = [4, 6, 9, 13, 19, 28, 42, 64].find((n) => n >= r) ?? 64;
    const key = `${state} ${size}`;
    let sprite = this.sprites.get(key);
    if (!sprite) this.sprites.set(key, (sprite = this.sprite(state, size)));
    const box = (sprite.width / this.ratio) * (r / size);
    this.context.drawImage(sprite, x - box / 2, y - box / 2, box, box);
  }

  private sprite(state: StarState | 'rays', r: number): HTMLCanvasElement {
    const { look, ratio } = this;
    const canvas = document.createElement('canvas');
    const half = Math.ceil(r * 2.4);
    canvas.width = canvas.height = Math.round(2 * half * ratio);
    const context = canvas.getContext('2d')!;
    context.scale(ratio, ratio);
    context.lineJoin = 'round';
    context.lineCap = 'round';
    const color = look.stars[state === 'rays' ? 'earned' : state];
    if (state === 'rays') {
      if (look.isBold)
        for (const [ink, thick] of [
          [look.line, r * 0.4],
          [color, r * 0.18],
        ] as const) {
          context.strokeStyle = ink;
          context.lineWidth = thick;
          context.beginPath();
          for (let i = 0; i < 10; i++) {
            const angle = (i + 0.5) * (TURN / 10) - TURN / 4;
            context.moveTo(half + Math.cos(angle) * r * 1.62, half + Math.sin(angle) * r * 1.62);
            context.lineTo(half + Math.cos(angle) * r * 1.95, half + Math.sin(angle) * r * 1.95);
          }
          context.stroke();
        }
      else {
        const glow = context.createRadialGradient(half, half, r * 0.3, half, half, r * 2.35);
        glow.addColorStop(0, color);
        glow.addColorStop(1, faded(color));
        context.globalAlpha = 0.6;
        context.fillStyle = glow;
        context.fillRect(0, 0, 2 * half, 2 * half);
      }
      return canvas;
    }
    if (look.isBold) {
      const shape = (grow: number, dx = 0, dy = 0) =>
        new Path2D(
          state === 'dim' || state === 'going'
            ? circleAt(half + dx, half + dy, r * 0.9 * grow)
            : starPath(half + dx, half + dy, r * 1.32 * grow, 5, 0.56)
        );
      const line = Math.max(0.9, r * 0.2);
      if (r > 5) {
        const shadow = r * 0.17;
        context.fillStyle = look.line;
        context.strokeStyle = look.line;
        context.lineWidth = line;
        context.fill(shape(1, shadow, shadow));
        context.stroke(shape(1, shadow, shadow));
      }
      context.fillStyle = color;
      context.strokeStyle = look.line;
      context.lineWidth = line;
      context.fill(shape(1));
      context.stroke(shape(1));
      return canvas;
    }
    if (state !== 'dim') {
      const glow = context.createRadialGradient(half, half, r * 0.3, half, half, r * 1.8);
      glow.addColorStop(0, color);
      glow.addColorStop(1, faded(color));
      context.globalAlpha = 0.32;
      context.fillStyle = glow;
      context.fillRect(0, 0, 2 * half, 2 * half);
      context.globalAlpha = 1;
    }
    context.fillStyle = color;
    if (isLit(state as StarState)) {
      const shape = new Path2D(starPath(half, half + r * 0.06, r * 1.18, 5, 0.6));
      context.strokeStyle = color;
      context.lineWidth = r * 0.3;
      context.stroke(shape);
      context.fill(shape);
      return canvas;
    }
    context.beginPath();
    context.arc(half, half, r * (state === 'dim' ? 0.78 : 0.92), 0, TURN);
    context.fill();
    context.strokeStyle = state === 'dim' ? look.line : 'rgba(255,255,255,0.75)';
    context.lineWidth = Math.max(1, r * 0.09);
    context.stroke();
    return canvas;
  }

  private moons(camera: Camera, star: Star, seconds: number, isHovered: boolean): void {
    const { context, look } = this;
    const { zoom } = camera.view;
    const r = 4.3 * zoom * (isHovered ? 1.35 : 1);
    moonPlaces(star, seconds).forEach((place, i) => {
      const { x, y } = camera.toScreen(place);
      context.fillStyle = look.moons[star.moons[i].kind];
      context.beginPath();
      context.arc(x, y, r, 0, TURN);
      context.fill();
      context.strokeStyle = look.isBold ? look.line : look.space;
      context.lineWidth = Math.max(1, 1.9 * zoom);
      context.stroke();
    });
    if (star.moons.length <= MOST_MOONS || zoom < 1) return;
    const { x, y } = camera.toScreen(star);
    const more = `+${star.moons.length - MOST_MOONS}`;
    context.font = `700 ${11 * zoom}px ${HEAD}`;
    context.textAlign = 'left';
    context.textBaseline = 'middle';
    context.strokeStyle = look.textEdge;
    context.lineWidth = 3.3 * zoom;
    context.strokeText(more, x + star.radius * 2.7 * zoom, y);
    context.fillStyle = look.text;
    context.fillText(more, x + star.radius * 2.7 * zoom, y);
  }

  /** A lecture was finished: its star flares up. */
  private flash(camera: Camera, star: Star, t: number): void {
    const { context, look } = this;
    const { x, y } = camera.toScreen(star);
    const r = Math.max(10, star.radius * camera.view.zoom);
    const far = r * (1.4 + 6 * (1 - (1 - t) ** 3));
    context.globalAlpha = 1 - t;
    const ring = (color: string, thick: number) => {
      context.strokeStyle = color;
      context.lineWidth = thick;
      context.beginPath();
      context.arc(x, y, far, 0, TURN);
      for (let i = 0; i < 12; i++) {
        const angle = (i * TURN) / 12;
        context.moveTo(x + Math.cos(angle) * far * 0.45, y + Math.sin(angle) * far * 0.45);
        context.lineTo(x + Math.cos(angle) * far * 0.8, y + Math.sin(angle) * far * 0.8);
      }
      context.stroke();
    };
    if (look.isBold) ring(look.line, r * 0.55);
    ring(look.wayLit, r * 0.28);
    context.globalAlpha = 1;
  }

  /** Everything gets dark but a round piece of the sky. */
  private spotlight(camera: Camera, star: Star, open: number): void {
    const { context, look } = this;
    const { x, y } = camera.toScreen(star);
    const small = Math.max(64, star.radius * camera.view.zoom * 4.2);
    const r = small + (1 - open) * Math.max(camera.width, camera.height) * 0.6;
    context.globalAlpha = open;
    context.fillStyle = look.shade;
    context.beginPath();
    context.rect(0, 0, camera.width, camera.height);
    context.arc(x, y, r, 0, TURN, true);
    context.fill();
    const ring = (color: string, thick: number) => {
      context.strokeStyle = color;
      context.lineWidth = thick;
      context.beginPath();
      context.arc(x, y, r, 0, TURN);
      context.stroke();
    };
    if (look.isBold) ring(look.line, 11);
    ring(look.wayLit, look.isBold ? 5 : 2);
    context.globalAlpha = 1;
  }

  /** An arrow over the lecture that is open, or that the search has found. */
  private pointer(x: number, y: number, seconds: number, isActive: boolean, size: number): void {
    const { context, look } = this;
    const top = y - Math.abs(Math.sin(seconds * 3.4)) * size * 0.5;
    const path = new Path2D(`M${x} ${top}l${-size * 0.8} ${-size}h${size * 1.6}z`);
    context.fillStyle = isActive ? look.moons.cut : look.wayLit;
    context.strokeStyle = look.isBold ? look.line : look.textEdge;
    context.lineWidth = Math.max(3, size * 0.46);
    context.stroke(path);
    context.fill(path);
  }

  /* ---------- Taara ---------- */

  private traveller(camera: Camera, scene: Scene, traveller: Traveller): void {
    const { context, look } = this;
    const { zoom } = camera.view;
    const size = Math.max(SMALLEST_SPARK, zoom);
    for (const { x, y, age } of traveller.sparks) {
      const at = camera.toScreen({ x, y });
      const r = (1 - age) * 8.5 * size;
      const spark = new Path2D(starPath(at.x, at.y, r, 4, 0.34));
      if (look.isBold) {
        context.strokeStyle = look.line;
        context.lineWidth = Math.max(1, 3 * size * (1 - age));
        context.stroke(spark);
      }
      context.fillStyle = age < 0.35 ? look.energy : look.wayLit;
      context.fill(spark);
    }
    const papers = [look.wayLit, look.moons.cut, look.moons.page, look.moons.picture, look.energy];
    for (const { x, y, turn, color, age } of traveller.confetti) {
      const at = camera.toScreen({ x, y });
      const [w, h] = [5.4 * size, 3.4 * size * (0.35 + 0.65 * Math.abs(Math.cos(turn * 1.7)))];
      context.save();
      context.globalAlpha = Math.min(1, (1 - age) * 4);
      context.translate(at.x, at.y);
      context.rotate(turn);
      context.fillStyle = papers[color];
      context.strokeStyle = look.isBold ? look.line : 'rgba(0,0,0,0)';
      context.lineWidth = Math.max(1, 1.8 * size);
      context.strokeRect(-w / 2, -h / 2, w, h);
      context.fillRect(-w / 2, -h / 2, w, h);
      context.restore();
    }
    const { x, y, stance } = traveller.now;
    const at = camera.toScreen({ x, y });
    const tall = tallAt(zoom);
    drawTaara(context, at.x, at.y, tall, stance, flairOf(scene.rating));
    const { words } = traveller;
    if (!words) return;
    const letters = clamp(13 * size, 12, 21);
    this.plate(at.x, at.y - tall * 1.02 - letters, [{ text: words, font: `800 ${letters}px ${HEAD}` }], letters);
  }

  /* ---------- The sun: rank and rating ---------- */

  private sun(camera: Camera, scene: Scene, seconds: number): void {
    const { context, look } = this;
    const { zoom } = camera.view;
    const { x, y } = camera.toScreen({ x: 0, y: 0 });
    const r = SUN * zoom;
    if (x < -r * 2 || y < -r * 2 || x > camera.width + r * 2 || y > camera.height + r * 2) return;
    const rank = rankAt(scene.rating ?? 0);
    const rays = new Path2D(starPath(x, y, r * 1.28, 16, 0.84, scene.isStill ? 0 : seconds * 0.05));
    context.fillStyle = look.isBold ? look.wayLit : 'rgba(251,191,36,0.16)';
    context.fill(rays);
    if (look.isBold) {
      context.strokeStyle = look.line;
      context.lineWidth = Math.max(1, 6 * zoom);
      context.stroke(rays);
    }
    context.beginPath();
    context.arc(x, y, r, 0, TURN);
    context.fillStyle = rank.color;
    context.fill();
    context.strokeStyle = look.isBold ? look.line : 'rgba(255,255,255,0.7)';
    context.lineWidth = Math.max(1, (look.isBold ? 7 : 3) * zoom);
    context.stroke();
    // How far it is to the next rank
    if (scene.rating !== null) {
      const thick = Math.max(1, 11 * zoom);
      const ring = (color: string, share: number) => {
        context.strokeStyle = color;
        context.lineWidth = thick;
        context.beginPath();
        context.arc(x, y, r - thick * 0.95, -TURN / 4, -TURN / 4 + TURN * share);
        context.stroke();
      };
      ring('rgba(10,10,10,0.22)', 1);
      ring(look.isBold ? look.line : '#ffffff', Math.max(0.02, rank.part));
    }
    if (!scene.badge) return;
    const size = r * 1.72;
    context.imageSmoothingQuality = 'high';
    context.drawImage(scene.badge, x - size / 2, y - size / 2, size, size);
  }

  /* ---------- Words ---------- */

  /** Measuring letters is slow, and the same words come back in every picture. */
  private readonly widths = new Map<string, number>();
  private widthOf(parts: readonly Words[], size: number): number {
    return parts.reduce((sum, part) => sum + this.measure(part), 0) + size * (0.55 * (parts.length - 1) + 1.1);
  }
  private measure({ text, font }: Words): number {
    const key = `${font} ${text}`;
    let width = this.widths.get(key);
    if (width === undefined) {
      if (this.widths.size > 4000) this.widths.clear();
      this.context.font = font;
      this.widths.set(key, (width = this.context.measureText(text).width));
    }
    return width;
  }

  /** A small plate with words, with its middle at this point. */
  private plate(x: number, y: number, parts: readonly Words[], size: number): Box {
    const { context, look } = this;
    const width = this.widthOf(parts, size);
    const height = size * 1.75;
    const box = { x: x - width / 2, y: y - height / 2, width, height };
    if (look.isBold) {
      const shadow = Math.max(2, size * 0.24);
      context.fillStyle = look.label.line;
      context.fillRect(box.x + shadow, box.y + shadow, width, height);
      context.fillStyle = look.label.ground;
      context.fillRect(box.x, box.y, width, height);
      context.strokeStyle = look.label.line;
      context.lineWidth = Math.max(1.5, size * 0.16);
      context.strokeRect(box.x, box.y, width, height);
    } else {
      context.fillStyle = look.label.ground;
      context.strokeStyle = look.label.line;
      context.lineWidth = 1;
      context.beginPath();
      context.roundRect(box.x, box.y, width, height, size * 0.5);
      context.fill();
      context.stroke();
    }
    context.textAlign = 'left';
    context.textBaseline = 'middle';
    let left = box.x + size * 0.55;
    context.fillStyle = look.label.text;
    for (const part of parts) {
      context.font = part.font;
      context.fillText(part.text, left, y + size * 0.05);
      left += this.measure(part) + size * 0.55;
    }
    return box;
  }

  /** The names of the playlists. A name that would cover another one is left out until there is room. */
  private names(camera: Camera, clusters: readonly Cluster[], scene: Scene): void {
    const { zoom } = camera.view;
    const size = clamp(17 * Math.sqrt(zoom) + 1, 10.5, 24);
    const sun = camera.toScreen({ x: 0, y: 0 });
    const half = SUN * zoom * 0.95;
    const taken: Box[] = [{ x: sun.x - half, y: sun.y - half, width: 2 * half, height: 2 * half }];
    if (scene.rating !== null && zoom > 0.16) {
      const big = clamp(23 * zoom, 11.5, 30);
      const rank = [
        { text: rankAt(scene.rating).title, font: `800 ${big}px ${HEAD}` },
        { text: scene.rating.toLocaleString('en-IN'), font: `800 ${big * 0.9}px ${NUM}` },
      ];
      taken.push(this.plate(sun.x, sun.y + half * 1.36, rank, big));
    }
    this.labels = [];
    const first = (cluster: Cluster) =>
      (cluster === scene.hovered ? 2 : 0) + (cluster.stars.some(({ video }) => video.id === scene.activeVideoId) ? 1 : 0);
    for (const cluster of [...clusters].sort((a, b) => first(b) - first(a) || b.radius - a.radius)) {
      const { x, y } = camera.toScreen(cluster);
      const r = cluster.radius * zoom;
      const { name } = cluster.playlist;
      const most = r > 60 ? 34 : 22;
      const shown = name.length > most ? `${name.slice(0, most - 2).trimEnd()}…` : name;
      const parts = [
        { text: shown, font: `800 ${size}px ${HEAD}` },
        { text: `${cluster.finished}/${cluster.stars.length}`, font: `700 ${size * 0.82}px ${NUM}` },
        ...(r > 90 ? [{ text: `Level ${cluster.level}`, font: `700 ${size * 0.78}px ${HEAD}` }] : []),
      ];
      const width = this.widthOf(parts, size);
      // Names of far playlists would cover the whole sky. They come with the mouse
      if (width > r * 4.2 && first(cluster) === 0) continue;
      // It sits on the ring, and stays in sight as long as there is something of the playlist to see
      const top = clamp(y - r, scene.head + size, Math.max(scene.head + size, y + r - size * 2));
      const [from, to] = [width / 2 + 6, camera.width - scene.side - width / 2 - 6];
      const left = Math.abs(clamp(x, from, to) - x) < Math.max(r - width / 2, r * 0.6) ? clamp(x, from, to) : x;
      if (top > camera.height + size || y + r < scene.head) continue;
      // Above, otherwise below
      const at = [top, y + r].find((middle) => {
        const box = { x: left - width / 2, y: middle - size * 0.9, width, height: size * 1.8 };
        return !taken.some((other) => touches(other, box));
      });
      if (at === undefined) continue;
      const box = this.plate(left, at, parts, size);
      taken.push(box);
      this.labels.push({ cluster, box, parts, size });
    }
  }
}

const circleAt = (x: number, y: number, r: number) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;
const touches = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
