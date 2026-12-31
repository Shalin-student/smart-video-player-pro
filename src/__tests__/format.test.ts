import { describe, expect, it } from 'vitest';
import {
  formatDurationHuman,
  formatTime,
  getVideoDisplayMeta,
  comparePaths,
  naturalCompare,
  parseYouTubeUrl,
  sortLocalFilesSmart,
} from '../utils/format';

describe('Format & URL Utilities', () => {
  it('formats timestamps with optional hours and milliseconds', () => {
    expect(formatTime(65)).toBe('1:05');
    expect(formatTime(3661)).toBe('1:01:01');
    expect(formatTime(14.3, true)).toBe('0:14.300');
  });

  it('formats human durations concisely', () => {
    expect(formatDurationHuman(45)).toBe('1m');
    expect(formatDurationHuman(5400)).toBe('1h 30m');
  });

  it('sorts lesson names naturally with numeric awareness', () => {
    const list = ['Lesson 10', 'Lesson 2', 'Lesson 1'];
    expect(list.sort(naturalCompare)).toEqual(['Lesson 1', 'Lesson 2', 'Lesson 10']);
  });

  it('keeps the chapters of a course together', () => {
    const files = [
      'Course/Ch 10/01 Last.mp4',
      'Course/Ch 2/02 Two.mp4',
      'Course/Ch 2/01 One.mp4',
      'Course/Ch 1/10 Ten.mp4',
      'Course/Ch 1/9 Nine.mp4',
      'Course/00 Welcome.mp4',
      'Course/Ch 2/01 One/extra.mp4',
    ];
    expect(files.sort(comparePaths)).toEqual([
      'Course/00 Welcome.mp4',
      'Course/Ch 1/9 Nine.mp4',
      'Course/Ch 1/10 Ten.mp4',
      'Course/Ch 2/01 One/extra.mp4',
      'Course/Ch 2/01 One.mp4',
      'Course/Ch 2/02 Two.mp4',
      'Course/Ch 10/01 Last.mp4',
    ]);
  });

  it('extracts YouTube video and playlist IDs across URL formats', () => {
    expect(parseYouTubeUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PL123')).toEqual({
      videoId: 'dQw4w9WgXcQ',
      playlistId: 'PL123',
    });
    expect(parseYouTubeUrl('https://youtu.be/abc123XYZ')).toEqual({
      videoId: 'abc123XYZ',
      playlistId: undefined,
    });
    expect(parseYouTubeUrl('https://www.youtube.com/shorts/short999')).toEqual({
      videoId: 'short999',
      playlistId: undefined,
    });
  });

  it('deduplicates explicit leading video numbers and assigns clean numbers to random names', () => {
    expect(getVideoDisplayMeta('003 - SSC CGL 2026 | Maths Intro', 2)).toEqual({
      badge: '003',
      cleanTitle: 'SSC CGL 2026 | Maths Intro',
      hasExplicitNumber: true,
    });
    expect(getVideoDisplayMeta('Trigonometry Shortcuts', 0)).toEqual({
      badge: '01',
      cleanTitle: 'Trigonometry Shortcuts',
      hasExplicitNumber: false,
    });
  });

  it('sorts user-numbered files numerically while preserving exact selection order for random names', () => {
    const randomSelected = [{ name: 'Zebra Intro.mp4' }, { name: 'Alpha Tricks.mp4' }, { name: 'Middle Class.mp4' }];
    expect(sortLocalFilesSmart(randomSelected).map((f) => f.name)).toEqual([
      'Zebra Intro.mp4',
      'Alpha Tricks.mp4',
      'Middle Class.mp4',
    ]);

    const numbered = [{ name: '003 - Intro.mp4' }, { name: '001 - Setup.mp4' }, { name: '002 - Basics.mp4' }];
    expect(sortLocalFilesSmart(numbered).map((f) => f.name)).toEqual([
      '001 - Setup.mp4',
      '002 - Basics.mp4',
      '003 - Intro.mp4',
    ]);
  });
});
