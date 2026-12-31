import { createDefaultState } from '../src/lib/storage';
import type { PlayerAppState, Playlist, ThemeMode, VideoItem } from '../src/types/player';
import { toLocalDateKey } from '../src/utils/format';

const COURSES: [name: string, lectures: number, topic: string][] = [
  ['SSC CGL Maths - Complete Course with previous year questions', 86, 'Percentage'],
  ['English Grammar for SSC and Banking', 54, 'Tenses'],
  ['Indian Polity (हिन्दी)', 38, 'संविधान'],
  ['ગુજરાતી વ્યાકરણ', 24, 'સંધિ'],
  ['Computer Basics', 12, 'Input devices'],
];

const daysAgo = (n: number) => {
  const day = new Date();
  day.setDate(day.getDate() - n);
  return day;
};

/** What the app has stored after some months of study: long names, several languages, notes, cards and a plan. */
export function studentLibrary(theme: ThemeMode = 'neobrutalism'): PlayerAppState {
  const state = createDefaultState();
  const playlists = COURSES.map(([name, count, topic], p): Playlist => {
    const finished = Math.floor(count * (0.36 - p * 0.05));
    const videos = Array.from({ length: count }, (_, i): VideoItem => {
      const duration = 1500 + ((i * 733 + p * 191) % 3600);
      return {
        id: `v-${p}-${i}`,
        title: `${String(i + 1).padStart(2, '0')} ${topic} - Part ${i + 1}${i % 9 === 4 ? ' with previous year questions of SSC CGL, CHSL and MTS explained in detail' : ''}`,
        folder: 'Videos',
        sourceType: 'local',
        src: '',
        duration,
        lastPosition: i < finished ? duration : i === finished ? Math.round(duration * 0.4) : 0,
        completed: i < finished,
        watchTime: i < finished ? Math.round(duration / 1.4) : i === finished ? 600 : 0,
        subtitleTracks: [],
        chapters: [],
        heatmapBuckets: i < finished && i % 7 === 0 ? Array.from({ length: 24 }, (_, b) => (b === (i * 5) % 24 ? 6 : 0)) : undefined,
        addedAt: daysAgo(140).toISOString(),
        fileSize: 180e6 + i * 4e6,
      };
    });
    return {
      id: `pl-${p}`,
      name,
      description: p === 0 ? 'Main course for the 2027 exam' : '',
      accentColor: '#4452ff',
      videos,
      createdAt: daysAgo(140 - p * 12).toISOString(),
      lastVideoId: videos[finished].id,
    };
  });
  const [maths] = playlists;
  const notes = ['Trick: 33 1/3% = 1/3', 'Compound interest formula\nA = P (1 + r/100)^n', 'Repeat this question'];
  const dailyStats: PlayerAppState['dailyStats'] = {};
  for (let n = 135; n >= 0; n--) {
    if (n % 5 === 3) continue;
    const date = toLocalDateKey(daysAgo(n));
    const part = { seconds: 1200 + ((n * 977) % 15000), videosCompleted: n % 3, sessions: 2, speedSum: 14, speedSamples: 10 };
    dailyStats[date] = { date, ...part, byPlaylist: { [`pl-${n % 4}`]: part } };
  }
  return {
    ...state,
    playlists,
    activePlaylistId: maths.id,
    activeVideoId: maths.lastVideoId!,
    dailyStats,
    bookmarks: Array.from({ length: 11 }, (_, i) => ({
      id: `b-${i}`,
      videoId: maths.lastVideoId!,
      playlistId: maths.id,
      timestamp: 60 + i * 95,
      title: notes[i % 3].split('\n')[0],
      note: notes[i % 3],
      tag: 'important' as const,
      createdAt: daysAgo(i).toISOString(),
    })),
    flashcards: Array.from({ length: 14 }, (_, i) => ({
      id: `c-${i}`,
      videoId: maths.videos[i].id,
      playlistId: maths.id,
      timestamp: 100 + i * 60,
      front: ['What is 37.5% as a fraction?', 'Formula: compound interest', 'Opposite of "abundant"'][i % 3],
      back: ['3/8', 'A = P (1 + r/100)^n', 'scarce'][i % 3],
      status: 'learning' as const,
      reviews: 2,
      repetitions: 1,
      intervalDays: 3,
      easeFactor: 2.5,
      dueAt: daysAgo(i < 6 ? 1 : -3 - i).toISOString(),
      createdAt: daysAgo(20).toISOString(),
    })),
    studyPlan: Array.from({ length: 24 }, (_, i) => {
      const video = maths.videos[20 + i];
      return {
        id: `p-${i}`,
        date: toLocalDateKey(daysAgo(10 - i)),
        playlistId: maths.id,
        videoId: video.id,
        videoTitle: video.title,
        playlistName: maths.name,
        status: 'scheduled' as const,
      };
    }),
    settings: { ...state.settings, theme, profile: { ...state.settings.profile, displayName: 'Shalin', signedIn: true } },
  };
}
