import { describe, expect, it } from 'vitest';
import { createBlankWhiteboardPage } from '../lib/whiteboardExport';
import type { Bookmark, PdfQueueItem, Playlist, VideoItem, WhiteboardPage } from '../types/player';
import { Camera, LEAST_ZOOM, MOST_ZOOM } from '../universe/Camera';
import { constellationOf, placeAround, Spot, STAR, SUN } from '../universe/layout';
import { homeOf, journeyOf } from '../universe/journey';
import { pick } from '../universe/pick';
import { Cluster, moonPlaces, MOST_MOONS, searchSky, skyOf, SkySource, Star, starOf } from '../universe/sky';
import { Traveller } from '../universe/Traveller';
import { flairOf } from '../universe/taara';

const lecture = (id: string, patch: Partial<VideoItem> = {}): VideoItem => ({
  id,
  title: `Lecture ${id}`,
  folder: 'SSC',
  sourceType: 'local',
  src: '',
  duration: 3600,
  lastPosition: 0,
  completed: false,
  watchTime: 0,
  subtitleTracks: [],
  chapters: [],
  addedAt: '2026-12-01',
  ...patch,
});
const playlist = (id: string, videos: VideoItem[], name = `Playlist ${id}`): Playlist => ({
  id,
  name,
  description: '',
  accentColor: '#4452ff',
  createdAt: '2026-12-01',
  videos,
});
const many = (id: string, count: number) =>
  playlist(
    id,
    Array.from({ length: count }, (_, i) => lecture(`${id}-${i}`))
  );
const source = (playlists: Playlist[], patch: Partial<SkySource> = {}): SkySource => ({
  playlists,
  bookmarks: [],
  pdfQueue: [],
  dailyStats: {},
  ...patch,
});
const note = (videoId: string, timestamp: number, text = 'Learn this'): Bookmark => ({
  id: `n${videoId}${timestamp}`,
  videoId,
  playlistId: 'a',
  timestamp,
  title: 'Note',
  note: text,
  tag: 'important',
  createdAt: '2026-12-01',
});
const distance = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.y - b.y);

describe('Where the stars stand', () => {
  it('gives a playlist the same shape every day, and another one another shape', () => {
    expect(constellationOf('maths', 20)).toEqual(constellationOf('maths', 20));
    expect(constellationOf('maths', 20)).not.toEqual(constellationOf('english', 20));
  });

  it('keeps stars apart from each other and inside their circle, for every size', () => {
    for (const count of [1, 2, 3, 5, 8, 11, 12, 30, 90, 400]) {
      for (const id of ['a', 'b', 'c']) {
        const { stars, radius } = constellationOf(id, count);
        expect(stars).toHaveLength(count);
        expect(Math.max(...stars.map((star) => Math.hypot(star.x, star.y)))).toBeLessThan(radius);
        let nearest = Infinity;
        stars.forEach((a, i) => stars.slice(i + 1).forEach((b) => (nearest = Math.min(nearest, distance(a, b)))));
        expect(nearest, `${count} stars of ${id}`).toBeGreaterThan(STAR * 2.8);
      }
    }
  });

  it('leads from each lecture to the next one without long jumps', () => {
    const { stars } = constellationOf('course', 120);
    const steps = stars.slice(1).map((star, i) => distance(star, stars[i]));
    expect(Math.max(...steps)).toBeLessThan(STAR * 11);
  });

  it('puts the playlists around the sun without two of them touching, on wide and on upright screens', () => {
    const radii = Array.from({ length: 60 }, (_, i) => 60 + ((i * 83) % 300));
    for (const wide of [0.6, 1, 1.7]) {
      const places = placeAround(radii, wide);
      places.forEach((a, i) => {
        expect(Math.hypot(a.x, a.y)).toBeGreaterThan(SUN + radii[i]);
        for (let k = i + 1; k < places.length; k++) expect(distance(a, places[k])).toBeGreaterThan(radii[i] + radii[k] + 40);
      });
      const width = Math.max(...places.map((p) => p.x)) - Math.min(...places.map((p) => p.x));
      const height = Math.max(...places.map((p) => p.y)) - Math.min(...places.map((p) => p.y));
      expect(Math.sign(width - height)).toBe(wide === 1 ? Math.sign(width - height) : Math.sign(wide - 1));
    }
  });

  it('grows at its edge: a new playlist moves nothing', () => {
    const old = Array.from({ length: 12 }, (_, i) => ({ ...many(`p${i}`, 5 + i), createdAt: `2026-11-${10 + i}` }));
    const fresh = { ...many('new', 30), createdAt: '2026-12-30' };
    const spots = (list: Playlist[]) => new Map(skyOf(source(list)).clusters.map(({ playlist, x, y }) => [playlist.id, { x, y }]));
    const [before, after] = [spots(old), spots([fresh, ...old])];
    expect(after.size).toBe(13);
    for (const [id, spot] of before) expect(after.get(id)).toEqual(spot);
  });

  it('is ready at once also for thousands of lectures', () => {
    const library = source(Array.from({ length: 200 }, (_, i) => many(`p${i}`, 5 + (i % 60))));
    const from = performance.now();
    expect(skyOf(library).clusters).toHaveLength(200);
    expect(performance.now() - from).toBeLessThan(400);
  });
});

describe('What a star shows', () => {
  it('goes from dim over started to finished and really watched', () => {
    const sky = skyOf(
      source([
        playlist('a', [
          lecture('1', { completed: true, earned: true }),
          lecture('2', { completed: true }),
          lecture('3', { lastPosition: 900, watchTime: 900 }),
          lecture('4'),
        ]),
        playlist('empty', []),
      ])
    );
    expect(sky.clusters).toHaveLength(1);
    const [cluster] = sky.clusters;
    expect(cluster.stars.map((star) => star.state)).toEqual(['earned', 'done', 'going', 'dim']);
    expect(cluster.stars.map((star) => star.part)).toEqual([1, 1, 0.25, 0]);
    expect(cluster).toMatchObject({ finished: 2, part: 2.25 / 4 });
    expect(cluster.level).toBeGreaterThanOrEqual(1);
  });

  it('has moons for notes, pictures for the PDF, cut pictures and written pages, in the order of the lecture', () => {
    const words = { fontSize: 22, bold: false, italic: false, underline: false, strikethrough: false, align: 'left', bgFill: false } as const;
    const page: WhiteboardPage = {
      ...createBlankWhiteboardPage('lined'),
      actions: [
        { ...words, id: 't', kind: 'text', color: '#000', size: 1, x: 0, y: 0, text: 'a : b\n= 3 : 5' },
        { id: 'i', kind: 'image', color: '#000', size: 1, x: 0, y: 0, w: 9, h: 9, dataUrl: 'data:,', moment: { videoId: '1', time: 40 } },
        { id: 'j', kind: 'image', color: '#000', size: 1, x: 0, y: 0, w: 9, h: 9, dataUrl: 'data:,' },
      ],
    };
    const empty = createBlankWhiteboardPage('lined');
    const picture = { id: 'q', videoId: '1', playlistId: 'a', timestamp: 90, label: 'Board' } as PdfQueueItem;
    const library = source([playlist('a', [lecture('1', { whiteboardPages: [empty, page] }), lecture('2')])], {
      bookmarks: [note('1', 120, 'Formula'), note('1', 5), note('other', 9)],
      pdfQueue: [picture],
    });
    const [first, second] = skyOf(library).clusters[0].stars;
    expect(first.moons.map(({ kind, time }) => [kind, time])).toEqual([
      ['note', 5],
      ['cut', 40],
      ['picture', 90],
      ['note', 120],
      ['page', null],
    ]);
    expect(first.moons.at(-1)).toMatchObject({ page: 1, text: 'Page 2: a : b = 3 : 5' });
    expect(second.moons).toEqual([]);
    // Pages that are written but not saved count too
    expect(skyOf(library, 1, (id) => (id === '2' ? [page] : null)).clusters[0].stars[1].moons).toHaveLength(1);
  });

  it('lets the moons go round without leaving their star', () => {
    const sky = skyOf(source([many('a', 3)], { bookmarks: Array.from({ length: 30 }, (_, i) => note('a-1', i)) }));
    const star = starOf(sky, 'a-1')!;
    for (const seconds of [0, 7, 100]) {
      const places = moonPlaces(star, seconds);
      expect(places).toHaveLength(MOST_MOONS);
      for (const place of places) expect(distance(place, star)).toBeLessThan(star.radius * 2.8);
    }
    expect(moonPlaces(star, 0)).not.toEqual(moonPlaces(star, 1));
  });

  it('connects every playlist with the sun or with a playlist that was placed before it', () => {
    const { clusters } = skyOf(source(Array.from({ length: 25 }, (_, i) => many(`p${i}`, 4 + i))));
    clusters.forEach((cluster, i) => {
      const before = [{ x: 0, y: 0 }, ...clusters.slice(0, i)];
      expect(before.some((one) => one.x === cluster.from.x && one.y === cluster.from.y)).toBe(true);
    });
  });
});

describe('Search in the sky', () => {
  const sky = skyOf(
    source([
      playlist('m', [lecture('1', { title: '01 Mensuration' }), lecture('2', { title: '02 Ratio basics' })], 'SSC Maths'),
      playlist('g', [lecture('3', { title: '01 भारत का भूगोल' })], 'Geography ratio special'),
    ])
  );
  const names = (query: string) => searchSky(sky, query).best.map((hit) => ('video' in hit ? hit.video.title : hit.playlist.name));

  it('finds lectures and playlists, words that begin like the search first', () => {
    expect(names('ratio')).toEqual(['Geography ratio special', '02 Ratio basics', '01 Mensuration']);
    expect(names('MATHS')).toEqual(['SSC Maths']);
    expect(names('भूगोल')).toEqual(['01 भारत का भूगोल']);
    expect(names('  ')).toEqual([]);
    expect(names('chess')).toEqual([]);
  });

  it('lights up a lecture also when its playlist has one of the words', () => {
    const { stars } = searchSky(sky, 'maths ratio');
    expect([...stars].map((star) => star.video.id)).toEqual(['1', '2']);
  });
});

describe('Looking around', () => {
  const camera = () => {
    const made = new Camera();
    made.resize(1000, 600);
    return made;
  };
  const close = (a: Spot, b: Spot) => {
    expect(a.x).toBeCloseTo(b.x, 4);
    expect(a.y).toBeCloseTo(b.y, 4);
  };

  it('goes from the screen to the sky and back', () => {
    const c = camera();
    c.view = { x: 120, y: -40, zoom: 0.7 };
    close(c.toScreen(c.toSky({ x: 321, y: 99 })), { x: 321, y: 99 });
    close(c.toScreen({ x: 120, y: -40 }), { x: 500, y: 300 });
  });

  it('zooms at the pointer, and not without an end', () => {
    const c = camera();
    const at = { x: 800, y: 150 };
    const before = c.toSky(at);
    c.zoomBy(1.8, at);
    close(c.toSky(at), before);
    c.zoomBy(1000, at);
    expect(c.view.zoom).toBe(MOST_ZOOM);
    c.zoomBy(1e-9, at);
    expect(c.view.zoom).toBe(LEAST_ZOOM);
  });

  it('gets softly to where the wheel wants it, and stays at the pointer on the way', () => {
    const c = camera();
    const at = { x: 200, y: 500 };
    const before = c.toSky(at);
    c.zoomSoftly(1.5, at);
    c.zoomSoftly(1.5, at);
    expect(c.view.zoom).toBe(1);
    let zoom = 1;
    for (let now = 0; c.isMoving && now < 5000; now += 16) {
      c.tick(now, 16);
      expect(c.view.zoom).toBeGreaterThanOrEqual(zoom);
      zoom = c.view.zoom;
      close(c.toSky(at), before);
    }
    expect(zoom).toBeCloseTo(2.25, 5);
  });

  it('flies to a place and stops there', () => {
    const c = camera();
    const to = c.fit({ left: 100, right: 500, top: 0, bottom: 200 });
    c.fly(to, 1000, 400);
    expect(c.tick(1200, 16)).toBe(true);
    expect(c.view.x).toBeGreaterThan(0);
    expect(c.view.x).toBeLessThan(300);
    c.tick(1400, 16);
    expect(c.view).toEqual(to);
    expect(c.isMoving).toBe(false);
    expect(c.tick(1416, 16)).toBe(false);
  });

  it('glides on after a pull and comes to rest', () => {
    const c = camera();
    c.glide(1, 0);
    for (let i = 0; i < 300 && c.isMoving; i++) c.tick(i * 16, 16);
    expect(c.isMoving).toBe(false);
    expect(c.view.x).toBeLessThan(-150);
    expect(c.view.x).toBeGreaterThan(-400);
  });
});

describe('What is under the pointer', () => {
  const sky = skyOf(source([many('a', 9), many('b', 14)], { bookmarks: [note('a-4', 30)] }));
  const camera = new Camera();
  camera.resize(1200, 800);
  const nobody = { labels: [] as { cluster: Cluster; box: { x: number; y: number; width: number; height: number }; parts: []; size: number }[] };
  const star = starOf(sky, 'a-4') as Star;
  const look = (zoom: number) => (camera.view = { x: star.x, y: star.y, zoom });

  it('finds a star, and its moon', () => {
    look(1.5);
    const middle = { x: 600, y: 400 };
    expect(pick(middle, camera, sky, nobody, 0, 3)).toMatchObject({ kind: 'star', star: { video: { id: 'a-4' } } });
    const moon = camera.toScreen(moonPlaces(star, 12)[0]);
    expect(pick(moon, camera, sky, nobody, 12, 3)).toMatchObject({ kind: 'moon', moon: { time: 30 } });
    expect(pick({ x: 600 + 45, y: 400 + 45 }, camera, sky, nobody, 0, 3)?.kind).not.toBe('star');
  });

  it('finds the whole playlist when its stars are too small to aim at', () => {
    look(0.2);
    expect(pick({ x: 600, y: 400 }, camera, sky, nobody, 0, 3)).toMatchObject({ kind: 'cluster', cluster: { playlist: { id: 'a' } } });
  });

  it('finds a playlist by its name', () => {
    look(1.5);
    const box = { x: 20, y: 20, width: 200, height: 30 };
    const painter = { labels: [{ cluster: sky.clusters[1], box, parts: [] as [], size: 12 }] };
    expect(pick({ x: 100, y: 35 }, camera, sky, painter, 0, 3)).toMatchObject({ kind: 'cluster', cluster: { playlist: { id: 'b' } } });
  });
});

describe('Taara', () => {
  /** A playlist where these lectures are finished. */
  const trail = (done: number[], look: Partial<Playlist> = {}, count = 8) =>
    skyOf(
      source([
        {
          ...playlist(
            't',
            Array.from({ length: count }, (_, i) => lecture(`t${i}`, { completed: done.includes(i) }))
          ),
          ...look,
        },
      ])
    ).clusters[0];
  const journey = (done: number[], current: number, seen?: number, seenDone?: number, count = 8) => {
    const look = seen === undefined ? {} : { lastSeenStarId: `t${seen}`, lastSeenDone: seenDone };
    return journeyOf(trail(done, look, count).stars, `t${current}`, look);
  };

  it('waits on the open lecture, or on the next one that is not finished', () => {
    const { stars } = trail([0, 1, 4]);
    expect(homeOf(stars, 't2')).toBe(2);
    expect(homeOf(stars, 't1')).toBe(2);
    expect(homeOf(stars, 't4')).toBe(5);
    expect(homeOf(stars, 'in another playlist')).toBe(2);
    // Behind the last one there is nothing: back to the first one that was left out
    expect(homeOf(trail([3, 7]).stars, 't7')).toBe(0);
    expect(homeOf(trail([0, 1, 2, 3, 4, 5, 6, 7]).stars, 't2')).toBe(7);
  });

  it('sits still while the open lecture is not finished, and at the first look', () => {
    expect(journey([0, 1], 2, 2, 2)).toEqual({ path: [2], fresh: [], isWon: false });
    expect(journey([0, 1], 2)).toEqual({ path: [2], fresh: [], isWon: false });
    // Another lecture was opened, but none was finished
    expect(journey([0, 1], 6, 2, 2)).toEqual({ path: [6], fresh: [], isWon: false });
    // One was marked as not finished again
    expect(journey([0], 1, 2, 2)).toEqual({ path: [1], fresh: [], isWon: false });
    // Her star is not there any more
    expect(journeyOf(trail([0, 1]).stars, 't2', { lastSeenStarId: 'gone', lastSeenDone: 1 }).path).toEqual([2]);
  });

  it('runs over every newly finished star to the next one', () => {
    expect(journey([0, 1, 2], 2, 2, 2)).toEqual({ path: [2, 3], fresh: [2], isWon: false });
    expect(journey([0, 1, 2, 3, 4], 5, 2, 2)).toEqual({ path: [2, 3, 4, 5], fresh: [2, 3, 4], isWon: false });
    // Two of those on her way were finished long ago
    expect(journey([0, 1, 2, 3, 4], 5, 2, 4)).toEqual({ path: [2, 3, 4, 5], fresh: [2], isWon: false });
    // She jumped ahead: over lectures that are still dark
    expect(journey([0, 1, 5], 5, 2, 2)).toEqual({ path: [2, 3, 4, 5, 6], fresh: [5], isWon: false });
    // And back to one that was left out
    expect(journey([1, 2, 3, 4, 5, 6, 7], 7, 7, 6)).toEqual({ path: [7, 6, 5, 4, 3, 2, 1, 0], fresh: [7], isWon: false });
  });

  it('celebrates a finished playlist once, also when she already sits on its last star', () => {
    const all = [0, 1, 2, 3, 4, 5, 6, 7];
    expect(journey(all, 7, 5, 5)).toEqual({ path: [5, 6, 7], fresh: [5, 6, 7], isWon: true });
    expect(journey(all, 7, 7, 7)).toEqual({ path: [7], fresh: [7], isWon: true });
    expect(journey(all, 7, 7, 8)).toEqual({ path: [7], fresh: [], isWon: false });
  });

  /** Lets time go by, and writes down what she does. */
  const film = (done: number[], current: number, seen: number, seenDone: number, count = 8) => {
    const cluster = trail(done, { lastSeenStarId: `t${seen}`, lastSeenDone: seenDone }, count);
    let arrived = 0;
    const traveller = new Traveller(cluster, journeyOf(cluster.stars, `t${current}`, cluster.playlist), () => (arrived += 1));
    const pictures = [];
    for (let ms = 0; ms < 14_000; ms += 16) {
      pictures.push({
        ms,
        ...traveller.now,
        arrived,
        isBusy: traveller.isBusy,
        lights: cluster.stars.map((_, i) => traveller.lightOf(i)),
        sparks: traveller.sparks.length,
      });
      traveller.tick(16);
    }
    return { cluster, pictures, traveller };
  };

  it('waits a moment, hops, runs and sits down. Then her new star is remembered, once and not earlier', () => {
    const { cluster, pictures } = film([0, 1, 2, 3], 4, 1, 1);
    const poses = pictures.map(({ stance }) => stance.pose).filter((pose, i, all) => pose !== all[i - 1]);
    expect(poses).toEqual(['sit', 'hop', 'run', 'settle', 'sit']);
    const at = (pose: string) => pictures.findIndex(({ stance }) => stance.pose === pose);
    expect(pictures[at('hop')].ms).toBeGreaterThan(700);
    const end = pictures.findIndex(({ isBusy }) => !isBusy);
    expect(pictures[end].ms).toBeLessThan(5000);
    expect(pictures.slice(0, end - 1).every(({ arrived }) => arrived === 0)).toBe(true);
    expect(pictures.at(-1)!.arrived).toBe(1);
    // From her star to the next open one, without a jump on the way
    expect(pictures[0].x).toBe(cluster.stars[1].x);
    expect(pictures.at(-1)!.x).toBe(cluster.stars[4].x);
    for (let i = 1; i < pictures.length; i++)
      expect(Math.hypot(pictures[i].x - pictures[i - 1].x, pictures[i].y - pictures[i - 1].y)).toBeLessThan(16);
    expect(pictures.some(({ sparks }) => sparks > 8)).toBe(true);
    expect(pictures[0].sparks + pictures.at(-1)!.sparks).toBe(0);
  });

  it('lights the stars one after the other, when she reaches them', () => {
    const { cluster, pictures } = film([0, 1, 2, 3], 4, 1, 1);
    expect(pictures[0].lights).toEqual([null, 0, 0, 0, null, null, null, null]);
    const litAt = [1, 2, 3].map((i) => pictures.findIndex(({ lights }) => lights[i]! > 0));
    expect([...litAt].sort((a, b) => a - b)).toEqual(litAt);
    for (const [k, i] of [2, 3].entries()) expect(Math.abs(pictures[litAt[k + 1]].x - cluster.stars[i].x)).toBeLessThan(12);
    expect(pictures.at(-1)!.lights.slice(1, 4)).toEqual([1, 1, 1]);
  });

  it('jumps for joy two times at the end of a playlist, and sits down again', () => {
    const { pictures } = film([0, 1, 2], 2, 2, 2, 3);
    const poses = pictures.map(({ stance }) => stance.pose).filter((pose, i, all) => pose !== all[i - 1]);
    expect(poses).toEqual(['sit', 'hop', 'victory', 'settle', 'sit']);
    const jumps = pictures.filter(({ stance }, i) => stance.pose === 'victory' && stance.time < (pictures[i - 1]?.stance.time ?? 0));
    expect(jumps.length).toBe(2);
    // She comes from standing, not from a run
    expect(pictures.find(({ stance }) => stance.pose === 'settle')!.stance.isFromStanding).toBe(true);
  });

  it('needs no more time for a hundred lectures than for ten, and goes straight there without motion', () => {
    const many = Array.from({ length: 100 }, (_, i) => i);
    const { pictures } = film(many, 100, 0, 0, 120);
    expect(pictures.find(({ isBusy }) => !isBusy)!.ms).toBeLessThan(10_000);
    const cluster = trail([0, 1], { lastSeenStarId: 't0', lastSeenDone: 0 });
    let arrived = 0;
    const still = new Traveller(cluster, journeyOf(cluster.stars, 't2', cluster.playlist), () => (arrived += 1));
    still.finish();
    expect([arrived, still.isBusy, still.now.x, still.now.stance.pose, still.lightOf(0), still.lightOf(1)]).toEqual([
      1,
      false,
      cluster.stars[2].x,
      'sit',
      1,
      1,
    ]);
  });

  it('gets stars on her helmet with the higher ranks', () => {
    expect([null, 0, 2599, 2600, 3299, 3300, 4399, 4400, 9700, 10_000].map(flairOf)).toEqual([0, 0, 0, 1, 1, 2, 2, 3, 3, 3]);
  });
});
