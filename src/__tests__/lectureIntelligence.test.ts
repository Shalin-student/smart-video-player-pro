import { describe, expect, it } from 'vitest';
import {
  bumpHeatmapBucket,
  computeCourseEtaAndTimeSaved,
  generateFlashcardsFromCues,
  HEATMAP_BUCKET_COUNT,
  summarizeTranscriptCues,
} from '../lib/lectureIntelligence';
import { buildSampleDailyStats } from '../lib/storage';
import { SubtitleCue } from '../types/player';

const SAMPLE_CUES: SubtitleCue[] = [
  { id: '1', start: 0, end: 4, text: 'Welcome everyone to this introductory lecture.' },
  { id: '2', start: 5, end: 10, text: 'Press Ctrl+K anywhere to search transcripts and visual bookmarks instantaneously.' },
  { id: '3', start: 11, end: 16, text: 'Enable Smart Silence Skipper to accelerate boring pauses automatically.' },
  { id: '4', start: 17, end: 22, text: 'Export timestamped notes and flashcards directly to Obsidian Markdown.' },
  { id: '5', start: 23, end: 27, text: 'Thanks for watching, see you in the next lesson.' },
];

describe('Offline Lecture Intelligence Engine', () => {
  it('extracts top salient bullets in chronological order offline', () => {
    const bullets = summarizeTranscriptCues(SAMPLE_CUES, 3);
    expect(bullets).toHaveLength(3);
    expect(bullets[0].timestamp).toBeLessThan(bullets[1].timestamp);
    expect(bullets[1].timestamp).toBeLessThan(bullets[2].timestamp);
  });

  it('auto-generates deduplicated SM-2 flashcards from transcript cues', () => {
    const existing = new Set<string>();
    const first = generateFlashcardsFromCues(SAMPLE_CUES, 'vid-1', 'pl-1', 'Lesson 01', existing, 3);
    expect(first).toHaveLength(3);
    expect(first[0].easeFactor).toBe(2.5);
    // Re-running with same existing set produces 0 duplicates
    const second = generateFlashcardsFromCues(SAMPLE_CUES, 'vid-1', 'pl-1', 'Lesson 01', existing, 3);
    expect(second).toHaveLength(0);
  });

  it('bumps personal difficulty heatmap buckets accurately within 0..23 bounds', () => {
    let buckets = bumpHeatmapBucket(undefined, 12, 24, 2);
    expect(buckets).toHaveLength(HEATMAP_BUCKET_COUNT);
    expect(buckets[12]).toBe(2);
    buckets = bumpHeatmapBucket(buckets, 12, 24, 3);
    expect(buckets[12]).toBe(5);
  });

  it('computes Course ETA and effective time saved from playback speed', () => {
    const samplePlaylists = [
      {
        id: 'pl-math',
        name: 'Quant Course',
        description: '30 lectures',
        accentColor: '#4452ff',
        createdAt: '2026-12-01T00:00:00.000Z',
        videos: [
          {
            id: 'v-1',
            title: 'Lecture 1',
            folder: 'Videos',
            sourceType: 'local' as const,
            src: '/demos/lesson-01-architecture.mp4',
            duration: 3600,
            lastPosition: 600,
            completed: false,
            watchTime: 600,
            subtitleTracks: [],
            chapters: [],
            addedAt: '2026-12-01T00:00:00.000Z',
          },
        ],
      },
    ];
    const eta = computeCourseEtaAndTimeSaved(samplePlaylists, buildSampleDailyStats());
    expect(eta.remainingSeconds).toBeGreaterThan(0);
    expect(eta.dailyPaceSeconds).toBeGreaterThan(0);
    expect(eta.estimatedDays).toBeGreaterThanOrEqual(1);
    expect(eta.timeSavedSeconds).toBeGreaterThan(0);
  });
});
