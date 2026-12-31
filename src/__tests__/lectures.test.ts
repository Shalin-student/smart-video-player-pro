import { describe, expect, it, vi } from 'vitest';
import {
  addReplay,
  applyProgress,
  chaptersOf,
  deletePlaylist,
  neighbour,
  openLecture,
  patchVideo,
  setOpenFile,
  toggleComplete,
} from '../app/lectures';
import { hashFor, readRoute } from '../app/routes';
import { StudyTimer } from '../app/StudyTimer';
import { onlyPlaybackChanged } from '../lib/liveProgress';
import { createDefaultState } from '../lib/storage';
import { REPORT_EVERY_MS, WatchProgress, WatchRecorder } from '../player/WatchRecorder';
import { PlayerAppState, Playlist, VideoItem } from '../types/player';

const TODAY = '2026-12-29';

const lecture = (id: string, patch: Partial<VideoItem> = {}): VideoItem => ({
  id,
  title: id,
  folder: 'SSC',
  sourceType: 'local',
  src: '',
  duration: 1000,
  lastPosition: 0,
  completed: false,
  watchTime: 0,
  subtitleTracks: [],
  chapters: [],
  addedAt: '2026-12-01',
  ...patch,
});
const playlist = (id: string, ids: string[]): Playlist => ({
  id,
  name: id,
  description: '',
  accentColor: '#000',
  createdAt: '2026-12-01',
  videos: ids.map((video) => lecture(video)),
});
const library = (): PlayerAppState => ({
  ...createDefaultState(),
  playlists: [playlist('maths', ['a', 'b', 'c']), playlist('english', ['x'])],
  activePlaylistId: 'maths',
  activeVideoId: 'a',
});
const video = (state: PlayerAppState, id: string) => state.playlists.flatMap((p) => p.videos).find((v) => v.id === id)!;
const watched = (patch: Partial<WatchProgress> = {}): WatchProgress => ({
  videoId: 'a',
  position: 50,
  duration: 1000,
  watched: 5,
  speed: 1.5,
  focus: 5,
  stretches: [],
  ...patch,
});

describe('progress of a lecture', () => {
  it('counts for the lecture, the day and the playlist', () => {
    const state = applyProgress(library(), watched(), TODAY);
    expect(video(state, 'a')).toMatchObject({ lastPosition: 50, watchTime: 5, completed: false });
    expect(state.dailyStats[TODAY]).toMatchObject({ seconds: 5, videosCompleted: 0 });
    expect(state.dailyStats[TODAY].byPlaylist?.maths.seconds).toBe(5);
  });

  it('leaves everything else exactly as it was, so only a small note is saved', () => {
    const before = library();
    const after = applyProgress(before, watched(), TODAY);
    expect(after.playlists[1]).toBe(before.playlists[1]);
    expect(after.playlists[0].videos[1]).toBe(before.playlists[0].videos[1]);
    expect(onlyPlaybackChanged(applyProgress(before, watched(), TODAY), applyProgress(after, watched({ position: 55 }), TODAY))).toBe(true);
  });

  it('finishes the lecture and its plan once, near the end', () => {
    const state = {
      ...library(),
      studyPlan: [{ id: 'p', date: TODAY, playlistId: 'maths', videoId: 'a', videoTitle: 'a', playlistName: 'maths', status: 'scheduled' as const }],
    };
    const done = applyProgress(applyProgress(state, watched({ position: 960 }), TODAY), watched({ position: 965 }), TODAY);
    expect(video(done, 'a').completed).toBe(true);
    expect(done.dailyStats[TODAY].videosCompleted).toBe(1);
    expect(done.studyPlan[0].status).toBe('completed');
  });

  it('dragging the seek bar near the end is not studying', () => {
    expect(video(applyProgress(library(), watched({ position: 960, watched: 0 }), TODAY), 'a').completed).toBe(false);
    expect(video(applyProgress(library(), watched({ position: 1000, watched: 0 }), TODAY), 'a').completed).toBe(true);
  });

  it('an unknown lecture changes nothing', () => {
    const state = library();
    expect(applyProgress(state, watched({ videoId: 'gone' }), TODAY)).toBe(state);
    expect(patchVideo(state, 'a', { title: 'a' })).toBe(state);
  });
});

describe('moving through a playlist', () => {
  const maths = playlist('maths', ['a', 'b', 'c']);
  it('knows the next and the previous lecture', () => {
    expect(neighbour(maths, 'a', 1, false)).toBe('b');
    expect(neighbour(maths, 'b', -1, false)).toBe('a');
  });
  it('starts again only when the playlist repeats', () => {
    expect(neighbour(maths, 'c', 1, false)).toBeNull();
    expect(neighbour(maths, 'c', 1, true)).toBe('a');
    expect(neighbour(maths, 'a', -1, true)).toBe('c');
    expect(neighbour(undefined, 'a', 1, true)).toBeNull();
  });
  it('remembers the last opened lecture', () => {
    const state = openLecture(library(), 'maths', 'c');
    expect(state).toMatchObject({ activePlaylistId: 'maths', activeVideoId: 'c' });
    expect(state.playlists[0].lastVideoId).toBe('c');
  });
});

describe('other changes', () => {
  it('only the open lecture keeps an address for its file', () => {
    let state = setOpenFile(library(), 'a', { url: 'blob:1', size: 10 });
    state = setOpenFile(state, 'b', { url: 'blob:2' });
    expect(state.playlists[0].videos.map((v) => v.src)).toEqual(['', 'blob:2', '']);
    expect(video(setOpenFile(state, 'b', null), 'b')).toMatchObject({ src: '', isEphemeral: true });
  });
  it('marks a lecture as finished and back', () => {
    const done = toggleComplete(library(), 'b', TODAY);
    expect(video(done, 'b').completed).toBe(true);
    expect(done.dailyStats[TODAY].videosCompleted).toBe(1);
    expect(video(toggleComplete(done, 'b', TODAY), 'b').completed).toBe(false);
  });
  it('remembers parts that were watched again', () => {
    const buckets = video(addReplay(library(), 'a', 500, 1000), 'a').heatmapBuckets!;
    expect(buckets.reduce((a, b) => a + b, 0)).toBeGreaterThan(0);
  });
  it('deletes a playlist with everything that belongs to it', () => {
    const state = deletePlaylist(library(), 'maths');
    expect(state.playlists.map((p) => p.id)).toEqual(['english']);
    expect(state).toMatchObject({ activePlaylistId: 'english', activeVideoId: 'x' });
  });
});

describe('WatchRecorder', () => {
  const setup = () => {
    let now = 0;
    const reports: WatchProgress[] = [];
    const recorder = new WatchRecorder(
      (progress) => reports.push(progress),
      () => now
    );
    recorder.open('a');
    return {
      recorder,
      reports,
      play: (seconds: number, from = 0, speed = 1.5) => {
        for (let i = 0; i <= seconds * 4; i++) {
          recorder.tick(from + (i / 4) * speed, 1000, speed, true);
          if (i < seconds * 4) now += 250;
        }
      },
      sleep: (ms: number) => (now += ms),
    };
  };

  it('reports only every few seconds, without losing a second', () => {
    const { recorder, reports, play } = setup();
    play(60);
    expect(reports.length).toBeLessThanOrEqual(60_000 / REPORT_EVERY_MS + 1);
    recorder.flush();
    expect(reports.reduce((sum, r) => sum + r.watched, 0)).toBeCloseTo(60, 5);
    expect(reports[reports.length - 1]).toMatchObject({ videoId: 'a', position: 90, speed: 1.5 });
  });

  it('does not count a sleeping computer as studying', () => {
    const { recorder, reports, play, sleep } = setup();
    play(2);
    sleep(3_600_000);
    play(2, 3);
    recorder.flush();
    expect(reports.reduce((sum, r) => sum + r.watched, 0)).toBeLessThanOrEqual(7);
  });

  it('reports the old lecture before a new one opens', () => {
    const { recorder, reports, play } = setup();
    play(2);
    recorder.open('b');
    expect(reports).toHaveLength(1);
    expect(reports[0]).toMatchObject({ videoId: 'a', position: 3 });
    recorder.flush();
    expect(reports).toHaveLength(1);
  });
});

describe('StudyTimer', () => {
  it('follows the real clock, pauses the video and shows the break message', () => {
    vi.useFakeTimers();
    vi.stubGlobal('window', globalThis);
    const onEnd = vi.fn();
    const timer = new StudyTimer(onEnd);
    timer.setMinutes(90);
    timer.toggle();
    vi.advanceTimersByTime(60_000);
    expect(timer.get()).toMatchObject({ running: true, remainingSec: 89 * 60 });
    timer.toggle();
    vi.advanceTimersByTime(600_000);
    expect(timer.get().remainingSec).toBe(89 * 60);
    timer.toggle();
    vi.advanceTimersByTime(89 * 60_000 + 250);
    expect(onEnd).toHaveBeenCalledExactlyOnceWith(90, true);
    expect(timer.get()).toMatchObject({ running: false, breakMinutes: 90 });
    timer.closeBreak();
    expect(timer.get()).toMatchObject({ breakMinutes: null, remainingSec: 90 * 60 });
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
});

describe('chapters of a course', () => {
  it('are its folders, with what is finished in each', () => {
    const videos = [
      lecture('welcome', { folder: 'SSC Maths' }),
      lecture('a1', { folder: 'Ch 1', completed: true }),
      lecture('a2', { folder: 'Ch 1' }),
      lecture('b1', { folder: 'Ch 2/Practice', completed: true }),
    ];
    expect([...chaptersOf(videos)]).toEqual([
      ['welcome', { name: 'SSC Maths', done: 0, all: 1 }],
      ['a1', { name: 'Ch 1', done: 1, all: 2 }],
      ['b1', { name: 'Ch 2 › Practice', done: 1, all: 1 }],
    ]);
  });

  it('are not shown for one folder, or when the lectures are mixed', () => {
    expect(chaptersOf([lecture('a'), lecture('b')]).size).toBe(0);
    expect(chaptersOf([lecture('a', { folder: 'x' }), lecture('b', { folder: 'y' }), lecture('c', { folder: 'x' })]).size).toBe(0);
    expect(chaptersOf([]).size).toBe(0);
  });
});

describe('addresses of the screens', () => {
  it('reads and writes them', () => {
    expect(readRoute('#player/pl%201/v2')).toEqual({ view: 'player', playlistId: 'pl 1', videoId: 'v2' });
    expect(readRoute('#planner')).toEqual({ view: 'planning' });
    expect(readRoute('#nothing')).toEqual({ view: 'home' });
    expect(readRoute('#player/%E0%A4%A/x').playlistId).toBeUndefined();
    expect(hashFor('player', 'pl 1', 'v2')).toBe('#player/pl%201/v2');
  });
});
