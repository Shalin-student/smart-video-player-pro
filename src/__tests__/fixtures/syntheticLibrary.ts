import {
  Bookmark,
  DailyWatchStats,
  Flashcard,
  PdfQueueItem,
  PlayerAppState,
  Playlist,
  StudyPlanItem,
  VideoItem,
  VideoSourceType,
} from '../../types/player';
import { DEFAULT_SETTINGS } from '../../lib/storage';

export const TINY_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

export const TINY_JPEG_DATA_URL =
  'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AVN//2Q==';

export const PRIVATE_PIN = '482193';
export const PRIVATE_AVATAR_MARKER = 'SECRET_AVATAR_MARKER_998877';
export const PRIVATE_AVATAR_DATA_URL = `data:image/png;base64,U0VDUkVUX0FWQVRBUl9NQVJLRVJfOTk4ODc3_${PRIVATE_AVATAR_MARKER}`;

const BASE_ISO = '2026-12-01T10:00:00.000Z';

function buildDeterministicDates(count: number): Record<string, DailyWatchStats> {
  const stats: Record<string, DailyWatchStats> = {};
  for (let i = 0; i < count; i++) {
    const day = 1 + (i % 28);
    const month = 10 + Math.floor(i / 28);
    const date = `2026-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    stats[date] = {
      date,
      seconds: 1200 + i * 180,
      videosCompleted: (i % 3) + 1,
      sessions: (i % 2) + 1,
      speedSum: 1.5 * 4,
      speedSamples: 4,
    };
  }
  return stats;
}

const CUSTOM_PREFIXES = [
  'Zebra Geometry — ज्यामिति 🔥',
  'Alpha Number Theory "Exact" & \'Single\'',
  'Kilo प्रतिशत (Percentage) Shortcuts 📐',
  'Bravo Algebra — बीजगणित Mastery',
  'Yankee Reasoning Syllogism',
  'Delta English Grammar: Subject-Verb "Agreement"',
  'Mike General Awareness — भारतीय संविधान',
  'Charlie Mensuration 3D Prisms & Cones',
];

const VERY_LONG_TITLE =
  'Lecture 86: Comprehensive SSC CGL 2027 Tier-1 & Tier-2 Revision Marathon covering Number Systems, Trigonometry, Coordinate Geometry, Algebra, Data Interpretation, Reading Comprehension, and "Special Edge-Case" Formulas — गणित एवं तर्कशक्ति पूर्ण अभ्यास सत्र 🚀📊';

export function build86(): PlayerAppState {
  const playlistId = 'pl-test-86';
  const videos: VideoItem[] = [];

  for (let i = 0; i < 86; i++) {
    const id = `vid-86-${String(i + 1).padStart(3, '0')}`;
    const completed = i < 40;
    const partlyWatched = i >= 40 && i < 45;
    const duration = 1800 + (i % 10) * 120;
    const lastPosition = completed ? duration : partlyWatched ? 420 + (i - 40) * 95 : 0;
    const watchTime = completed ? duration + 60 : lastPosition;

    const title =
      i === 85
        ? VERY_LONG_TITLE
        : `${CUSTOM_PREFIXES[i % CUSTOM_PREFIXES.length]} [Part ${86 - i}]`;

    const video: VideoItem = {
      id,
      title,
      folder: 'SSC Maths',
      sourceType: 'local',
      src: '',
      duration,
      lastPosition,
      completed,
      watchTime,
      subtitleTracks:
        i === 0
          ? [
              {
                id: 'sub-86-1',
                label: 'English + हिंदी',
                lang: 'en',
                cues: [
                  { id: 'cue-1', start: 0, end: 5.5, text: 'Welcome to "SSC 2027" — नमस्ते!' },
                  { id: 'cue-2', start: 5.5, end: 12, text: 'If a < b && c > d then x = 2.' },
                ],
              },
            ]
          : [],
      chapters:
        i === 0
          ? [
              { id: 'ch-1', title: 'Intro & Syllabus', start: 0, end: 300 },
              { id: 'ch-2', title: 'Core Problems 🔥', start: 300, end: 1800 },
            ]
          : [],
      addedAt: BASE_ISO,
      fileSize: 52_000_000 + i * 1024,
      isEphemeral: true,
      hasVaultBlob: false,
      hasFileHandle: false,
    };

    if (i === 0) {
      video.activeSubtitleId = 'sub-86-1';
      video.notesMarkdown = '# Notes\n\n- Key formula: $a^2 - b^2 = (a-b)(a+b)$\n- हिंदी नोट्स ✅';
      video.heatmapBuckets = Array.from({ length: 24 }, (_, b) => (b % 5) * 2);
      video.notebookSnapshots = [{ id: 'snap-1', time: 125, url: TINY_PNG_DATA_URL }];
    }

    videos.push(video);
  }

  const playlist: Playlist = {
    id: playlistId,
    name: 'TEST – SSC 2027 Maths Foundation (86 Lectures)',
    description: 'Deterministic 86-lecture course with Hindi, emoji 🔥, and "quotes".',
    accentColor: '#4452ff',
    coverThumbnail: TINY_PNG_DATA_URL,
    videos,
    createdAt: BASE_ISO,
    lastWatchedAt: '2026-12-20T15:30:00.000Z',
    lastVideoId: videos[40].id,
    hasPersistentFolder: false,
    skipIntroSeconds: 12,
    skipOutroSeconds: 15,
  };

  const tags = ['concept', 'important', 'question', 'review'] as const;
  const bookmarks: Bookmark[] = Array.from({ length: 25 }, (_, i) => ({
    id: `bm-86-${String(i + 1).padStart(2, '0')}`,
    videoId: videos[i].id,
    playlistId,
    timestamp: 90 + i * 45,
    title: `Bookmark #${i + 1}: सूत्र "Key" 💡`,
    note: `Important derivation note ${i + 1} with 'quotes' and हिंदी text.`,
    tag: tags[i % tags.length],
    ...(i % 3 === 0 ? { thumbnail: TINY_JPEG_DATA_URL } : {}),
    createdAt: BASE_ISO,
  }));

  const pdfQueue: PdfQueueItem[] = [
    {
      id: 'pdf-86-1',
      videoId: videos[0].id,
      playlistId,
      timestamp: 240,
      timestampLabel: '04:00',
      label: 'Formula Sheet Capture 1',
      note: 'Revise before mock test',
      jpegDataUrl: TINY_JPEG_DATA_URL,
      width: 640,
      height: 360,
      createdAt: BASE_ISO,
    },
  ];

  const flashcards: Flashcard[] = [
    {
      id: 'fc-86-1',
      videoId: videos[1].id,
      playlistId,
      timestamp: 310,
      front: 'What is the sum of interior angles of an n-sided polygon?',
      back: '(n - 2) × 180°',
      status: 'learning',
      reviews: 3,
      easeFactor: 2.36,
      intervalDays: 6,
      repetitions: 2,
      dueAt: '2026-12-28T00:00:00.000Z',
      createdAt: BASE_ISO,
    },
  ];

  const statuses = ['scheduled', 'in_progress', 'completed', 'missed'] as const;
  const studyPlan: StudyPlanItem[] = Array.from({ length: 15 }, (_, i) => ({
    id: `plan-86-${String(i + 1).padStart(2, '0')}`,
    date: `2026-12-${String(10 + i).padStart(2, '0')}`,
    playlistId,
    videoId: videos[40 + i].id,
    videoTitle: videos[40 + i].title,
    playlistName: playlist.name,
    status: statuses[i % statuses.length],
    ...(i % 2 === 0 ? { note: `Solve 20 PYQs after lecture ${i + 1}` } : {}),
  }));

  return {
    playlists: [playlist],
    activePlaylistId: playlistId,
    activeVideoId: videos[40].id,
    bookmarks,
    pdfQueue,
    flashcards,
    dailyStats: buildDeterministicDates(30),
    studyPlan,
    settings: {
      ...DEFAULT_SETTINGS,
      theme: 'alabaster',
      playbackRate: 1.5,
      volume: 0.75,
      dailyGoalMinutes: 90,
      profile: {
        displayName: 'Test Learner — शालिन',
        studyGoal: 'SSC CGL 2027 Top 100 🎯',
        pinEnabled: false,
        signedIn: true,
      },
      hub: {
        ...DEFAULT_SETTINGS.hub,
        hubTitle: 'TEST STUDY HUB',
      },
    },
  };
}

export function build500(): PlayerAppState {
  const counts = [90, 85, 85, 80, 80, 80]; // total = 500
  const names = [
    'TEST – 01 Quantitative Aptitude — गणित',
    'TEST – 02 General Intelligence & Reasoning 🧠',
    'TEST – 03 English Comprehension "Pro"',
    'TEST – 04 General Awareness & Polity 🇮🇳',
    'TEST – 05 Computer Knowledge & Shortcuts',
    'TEST – 06 Mock Test Video Solutions 🔥',
  ];
  const accents = ['#4452ff', '#8b68cc', '#34a89a', '#ea6a2c', '#e11d48', '#0284c7'];
  const sourceTypes: VideoSourceType[] = ['local', 'url', 'youtube'];

  const playlists: Playlist[] = [];
  const bookmarks: Bookmark[] = [];
  const studyPlan: StudyPlanItem[] = [];

  let globalIdx = 0;
  for (let p = 0; p < 6; p++) {
    const plId = `pl-test-500-${p + 1}`;
    const videos: VideoItem[] = [];
    for (let v = 0; v < counts[p]; v++) {
      globalIdx += 1;
      const sourceType = sourceTypes[(globalIdx - 1) % sourceTypes.length];
      const vId = `vid-500-${p + 1}-${String(v + 1).padStart(3, '0')}`;
      const completed = v < 25;
      const duration = 1200 + (v % 15) * 90;
      const lastPosition = completed ? duration : v < 30 ? 250 + v * 15 : 0;

      const item: VideoItem = {
        id: vId,
        title:
          v === counts[p] - 1 && p === 5
            ? VERY_LONG_TITLE
            : `${CUSTOM_PREFIXES[(p + v) % CUSTOM_PREFIXES.length]} #${counts[p] - v}`,
        folder: `Folder ${p + 1}`,
        sourceType,
        src:
          sourceType === 'local'
            ? ''
            : sourceType === 'url'
            ? `https://example.com/lectures/pl${p + 1}/lec${v + 1}.mp4`
            : `https://www.youtube.com/watch?v=dQw4w9WgXcQ`,
        duration,
        lastPosition,
        completed,
        watchTime: completed ? duration : lastPosition,
        subtitleTracks: [],
        chapters: [],
        addedAt: BASE_ISO,
        ...(sourceType === 'youtube' ? { youtubeId: 'dQw4w9WgXcQ' } : {}),
        ...(sourceType === 'local'
          ? { isEphemeral: true, hasVaultBlob: false, hasFileHandle: false }
          : { isEphemeral: false, hasVaultBlob: false, hasFileHandle: false }),
      };

      videos.push(item);

      if (v < 6) {
        bookmarks.push({
          id: `bm-500-${p + 1}-${v + 1}`,
          videoId: vId,
          playlistId: plId,
          timestamp: 60 + v * 30,
          title: `Note P${p + 1}L${v + 1}`,
          note: `Summary for ${item.title}`,
          tag: 'important',
          createdAt: BASE_ISO,
        });
      }

      if (v >= 25 && v < 30) {
        studyPlan.push({
          id: `plan-500-${p + 1}-${v + 1}`,
          date: `2026-12-${String(1 + ((p * 5 + v) % 28)).padStart(2, '0')}`,
          playlistId: plId,
          videoId: vId,
          videoTitle: item.title,
          playlistName: names[p],
          status: 'scheduled',
        });
      }
    }

    playlists.push({
      id: plId,
      name: names[p],
      description: `Synthetic course ${p + 1} with ${counts[p]} mixed-source lectures.`,
      accentColor: accents[p],
      videos,
      createdAt: BASE_ISO,
      lastWatchedAt: BASE_ISO,
      lastVideoId: videos[25].id,
      hasPersistentFolder: false,
    });
  }

  return {
    playlists,
    activePlaylistId: playlists[0].id,
    activeVideoId: playlists[0].videos[25].id,
    bookmarks,
    pdfQueue: [],
    flashcards: [],
    dailyStats: buildDeterministicDates(45),
    studyPlan,
    settings: {
      ...DEFAULT_SETTINGS,
      theme: 'neobrutalism',
      playbackRate: 1.75,
      dailyGoalMinutes: 120,
      profile: {
        displayName: 'SSC Aspirant 500',
        studyGoal: 'Finish 500 Lectures',
        pinEnabled: false,
        signedIn: true,
      },
    },
  };
}

export function buildPrivate(): PlayerAppState {
  const base = build86();
  return {
    ...base,
    playlists: base.playlists.map((pl) => ({
      ...pl,
      hasPersistentFolder: true,
      videos: pl.videos.slice(0, 5).map((v, idx) => ({
        ...v,
        src: `blob:http://localhost:5199/synthetic-blob-${idx + 1}`,
        isEphemeral: false,
        hasVaultBlob: true,
        hasFileHandle: true,
      })),
    })),
    bookmarks: base.bookmarks.slice(0, 3),
    studyPlan: base.studyPlan.slice(0, 3),
    settings: {
      ...base.settings,
      profile: {
        displayName: 'Private Learner',
        studyGoal: 'Confidential Exam Prep',
        pinEnabled: true,
        pinCode: PRIVATE_PIN,
        signedIn: false,
        avatarDataUrl: PRIVATE_AVATAR_DATA_URL,
      },
    },
  };
}

export function buildDirty(): PlayerAppState {
  const base = build86();
  const pl1 = base.playlists[0];
  const v1 = {
    ...pl1.videos[0],
    duration: Number.POSITIVE_INFINITY,
    lastPosition: Number.NaN,
    watchTime: Number.NEGATIVE_INFINITY,
    title: '' as string,
  };
  const v2 = {
    ...pl1.videos[1],
    id: v1.id, // Duplicate lecture ID
  };
  const plDup: Playlist = {
    ...pl1,
    id: pl1.id, // Duplicate playlist ID
    name: 'TEST – Duplicate Playlist Copy',
    videos: [
      {
        ...pl1.videos[2],
        title: undefined as unknown as string,
      },
    ],
  };

  return {
    ...base,
    playlists: [
      {
        ...pl1,
        videos: [v1, v2],
      },
      plDup,
    ],
    bookmarks: [
      {
        ...base.bookmarks[0],
        playlistId: pl1.id,
        videoId: v1.id,
      },
      {
        id: 'bm-orphan-1',
        playlistId: 'pl-does-not-exist',
        videoId: 'vid-does-not-exist',
        timestamp: 50,
        title: 'Orphan Bookmark',
        note: 'Points to deleted lecture',
        tag: 'concept',
        createdAt: BASE_ISO,
      },
    ],
    pdfQueue: [],
    flashcards: [],
    studyPlan: [],
  };
}
