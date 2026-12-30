import { skillOf } from '../game/skills';
import type { ImageAction } from '../lib/pauseCanvas';
import { isWhiteboardPageNonEmpty } from '../lib/whiteboardExport';
import type { Bookmark, PdfQueueItem, PlayerAppState, Playlist, VideoItem, WhiteboardPage } from '../types/player';
import { constellationOf, placeAround, Spot, STAR, SUN } from './layout';

/** How a star looks: not started, started, finished, and really watched to the end. */
export type StarState = 'dim' | 'going' | 'done' | 'earned';

export type MoonKind = 'note' | 'cut' | 'page' | 'picture';
/** Something that the student has kept from a lecture. */
export interface Moon {
  kind: MoonKind;
  text: string;
  /** The second of the lecture, or null for a page of the notebook. */
  time: number | null;
  /** The page of the notebook. */
  page?: number;
}

export interface Star extends Spot {
  video: VideoItem;
  index: number;
  radius: number;
  state: StarState;
  /** From 0 to 1. */
  part: number;
  moons: Moon[];
}

export interface Cluster extends Spot {
  playlist: Playlist;
  radius: number;
  /** Where its branch comes from: the sun or a constellation that stands nearer to it. */
  from: Spot & { radius: number };
  stars: Star[];
  finished: number;
  level: number;
  /** From 0 to 1. */
  part: number;
}

export interface Sky {
  clusters: Cluster[];
  /** The place that everything needs, with the sun in it. */
  bounds: { left: number; top: number; right: number; bottom: number };
}

export type SkySource = Pick<PlayerAppState, 'playlists' | 'bookmarks' | 'pdfQueue' | 'dailyStats'>;

export const MOST_MOONS = 9;

export function stateOf(video: VideoItem): StarState {
  if (video.completed) return video.earned ? 'earned' : 'done';
  return video.lastPosition > 1 || video.watchTime > 0 ? 'going' : 'dim';
}

const partOf = (video: VideoItem) => (video.completed ? 1 : video.duration > 0 ? Math.min(0.99, video.lastPosition / video.duration) : 0);

/** Notes, pictures for the PDF, cut pictures and pages of the notebook. */
export function moonsOf(video: VideoItem, notes: readonly Bookmark[], pictures: readonly PdfQueueItem[], pages: readonly WhiteboardPage[]): Moon[] {
  const moons: Moon[] = notes.map((note) => ({ kind: 'note', text: note.note || note.title, time: note.timestamp }));
  for (const picture of pictures) moons.push({ kind: 'picture', text: picture.label || 'Picture for the PDF', time: picture.timestamp });
  pages.forEach((page, i) => {
    if (!isWhiteboardPageNonEmpty(page)) return;
    const words = page.actions.flatMap((action) => (action.kind === 'text' ? [action.text.replace(/\s+/g, ' ').trim()] : [])).join(' ');
    moons.push({ kind: 'page', text: words ? `Page ${i + 1}: ${words}` : `Page ${i + 1} of the notebook`, time: null, page: i });
    for (const action of page.actions) {
      const { moment } = action as ImageAction;
      if (action.kind === 'image' && moment?.videoId === video.id)
        moons.push({ kind: 'cut', text: `Cut out on page ${i + 1}`, time: moment.time, page: i });
    }
  });
  return moons.sort((a, b) => (a.time ?? Infinity) - (b.time ?? Infinity));
}

/** Long lectures are larger stars. */
const sizeOf = (video: VideoItem) => STAR * (0.86 + 0.5 * Math.min(1, video.duration / 7200));

const shapes = new Map<string, ReturnType<typeof constellationOf>>();
function shapeOf({ id, videos }: Playlist) {
  const key = `${videos.length} ${id}`;
  let shape = shapes.get(key);
  if (!shape) shapes.set(key, (shape = constellationOf(id, videos.length)));
  return shape;
}

function byVideo<T extends { videoId: string }>(list: readonly T[]): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const item of list) {
    const own = map.get(item.videoId);
    if (own) own.push(item);
    else map.set(item.videoId, [item]);
  }
  return map;
}

/** The library as a sky. `wide` is the shape of the screen, `draftOf` gives the pages of a notebook that are not saved yet. */
export function skyOf(
  { playlists, bookmarks, pdfQueue, dailyStats }: SkySource,
  wide?: number,
  draftOf: (videoId: string) => WhiteboardPage[] | null = () => null
): Sky {
  // The oldest ones stand next to the sun. So the sky grows at its edge, and nothing in it moves
  const full = playlists.filter((playlist) => playlist.videos.length > 0).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const places = placeAround(
    full.map((playlist) => shapeOf(playlist).radius),
    wide
  );
  const notes = byVideo(bookmarks);
  const pictures = byVideo(pdfQueue);
  const bounds = { left: -340, top: -260, right: 340, bottom: 260 };
  const roots = [{ x: 0, y: 0, radius: SUN }];
  const clusters = full.map((playlist, i): Cluster => {
    const shape = shapeOf(playlist);
    const { x, y } = places[i];
    const away = (root: (typeof roots)[number]) => Math.hypot(root.x - x, root.y - y) - root.radius;
    const from = roots.reduce((best, root) => (away(root) < away(best) ? root : best));
    roots.push({ x, y, radius: shape.radius });
    const stars = playlist.videos.map((video, index): Star => ({
      video,
      index,
      x: x + shape.stars[index].x,
      y: y + shape.stars[index].y,
      radius: sizeOf(video),
      state: stateOf(video),
      part: partOf(video),
      moons: moonsOf(video, notes.get(video.id) ?? [], pictures.get(video.id) ?? [], draftOf(video.id) ?? video.whiteboardPages ?? []),
    }));
    bounds.left = Math.min(bounds.left, x - shape.radius);
    bounds.right = Math.max(bounds.right, x + shape.radius);
    bounds.top = Math.min(bounds.top, y - shape.radius - 40);
    bounds.bottom = Math.max(bounds.bottom, y + shape.radius);
    return {
      playlist,
      x,
      y,
      radius: shape.radius,
      from,
      stars,
      finished: stars.filter((star) => star.part === 1).length,
      level: skillOf(playlist, dailyStats).level,
      part: stars.reduce((sum, star) => sum + star.part, 0) / stars.length,
    };
  });
  return { clusters, bounds };
}

export function starOf(sky: Sky, videoId: string): Star | null {
  for (const cluster of sky.clusters) for (const star of cluster.stars) if (star.video.id === videoId) return star;
  return null;
}
export const clusterOf = (sky: Sky, star: Star): Cluster | undefined => sky.clusters.find((cluster) => cluster.stars[star.index] === star);

/** Where the moons of a star are now. Every one has its own speed, on up to two rings. */
export function moonPlaces(star: Star, seconds: number): Spot[] {
  const shown = Math.min(MOST_MOONS, star.moons.length);
  const inner = Math.min(5, shown);
  return Array.from({ length: shown }, (_, i) => {
    const isInner = i < inner;
    const count = isInner ? inner : shown - inner;
    const r = star.radius * (isInner ? 1.95 : 2.65);
    const angle = (isInner ? i : i - inner) * ((2 * Math.PI) / count) + (isInner ? 0.22 : -0.15) * seconds + star.index;
    return { x: star.x + Math.cos(angle) * r, y: star.y + Math.sin(angle) * r };
  });
}

/** Lectures and playlists with these words, the best ones first. */
export function searchSky(sky: Sky, query: string): { stars: Set<Star>; clusters: Set<Cluster>; best: (Star | Cluster)[] } {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const stars = new Set<Star>();
  const clusters = new Set<Cluster>();
  const best: (Star | Cluster)[] = [];
  if (words.length === 0) return { stars, clusters, best };
  const fits = (text: string) => words.every((word) => text.toLowerCase().includes(word));
  for (const cluster of sky.clusters) {
    if (fits(cluster.playlist.name)) {
      clusters.add(cluster);
      best.push(cluster);
    }
    for (const star of cluster.stars) if (fits(star.video.title) || fits(`${star.video.title} ${cluster.playlist.name}`)) stars.add(star);
  }
  for (const cluster of sky.clusters) for (const star of cluster.stars) if (stars.has(star) && fits(star.video.title)) best.push(star);
  // "ratio" finds Ratio before Mensuration
  const isLate = (hit: Star | Cluster) => {
    const text = ` ${('video' in hit ? hit.video.title : hit.playlist.name).toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')}`;
    return words.every((word) => text.includes(` ${word}`)) ? 0 : 1;
  };
  return {
    stars,
    clusters,
    best: best
      .map((hit) => [isLate(hit), hit] as const)
      .sort(([a], [b]) => a - b)
      .map(([, hit]) => hit),
  };
}
