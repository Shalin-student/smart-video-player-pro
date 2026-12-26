import { describe, expect, it } from 'vitest';
import { buildSampleDailyStats, createDefaultState, sanitizeAppState } from '../lib/storage';

describe('Storage Sanitizer & Honest Day-1 Defaults', () => {
  it('starts fresh users with clean empty playlists, studyPlan, dailyStats, and Neobrutalism default theme', () => {
    const fresh = createDefaultState();
    expect(fresh.playlists).toHaveLength(0);
    expect(fresh.studyPlan).toHaveLength(0);
    expect(Object.keys(fresh.dailyStats)).toHaveLength(0);
    expect(fresh.settings.theme).toBe('neobrutalism');
    const sample = buildSampleDailyStats();
    expect(Object.keys(sample).length).toBeGreaterThanOrEqual(20);
  });

  it('sanitizes malformed/partial backups and flags local blob URLs as ephemeral', () => {
    const partialBackup = {
      playlists: [
        {
          id: 'pl-custom',
          name: 'Algorithms',
          description: '',
          accentColor: '#6366f1',
          videos: [
            {
              id: 'v-local',
              title: 'Lecture 1',
              folder: 'Week 1',
              sourceType: 'local',
              src: 'blob:http://localhost/dead-uuid',
              duration: 600,
              lastPosition: 120,
              completed: false,
              watchTime: 120,
              subtitleTracks: [],
              chapters: [],
              addedAt: '2026-12-01T00:00:00.000Z',
            },
          ],
          createdAt: '2026-12-01T00:00:00.000Z',
        },
      ],
      settings: {
        theme: 'dark', // legacy v1 theme name should migrate safely
      },
    };

    const clean = sanitizeAppState(partialBackup as unknown as Parameters<typeof sanitizeAppState>[0], true);
    expect(clean.playlists).toHaveLength(1);
    expect(clean.playlists[0].videos[0].isEphemeral).toBe(true);
    expect(clean.settings.theme).toBe('obsidian');
    expect(clean.settings.audioEq.bands).toHaveLength(5);
    expect(clean.activePlaylistId).toBe('pl-custom');
    expect(clean.activeVideoId).toBe('v-local');
  });
});
