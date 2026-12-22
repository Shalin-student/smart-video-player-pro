import { describe, expect, it } from 'vitest';
import {
  exportCourseToObsidianMarkdown,
  findActiveCue,
  parseSubtitleText,
} from '../utils/subtitles';
import { Bookmark, Flashcard, Playlist } from '../types/player';

describe('Subtitle Engine (SRT & VTT)', () => {
  it('parses SRT with CRLF, BOM, and HTML tags cleanly', () => {
    const srt = `\uFEFF1\r\n00:00:01,250 --> 00:00:04,500\r\n<i>Hello</i> <b>World</b>\r\n\r\n2\r\n00:00:06,000 --> 00:00:09,200\r\nSecond cue\r\nLine two`;
    const cues = parseSubtitleText(srt);
    expect(cues).toHaveLength(2);
    expect(cues[0].start).toBeCloseTo(1.25);
    expect(cues[0].end).toBeCloseTo(4.5);
    expect(cues[0].text).toBe('Hello World');
    expect(cues[1].text).toBe('Second cue\nLine two');
  });

  it('parses WebVTT ignoring header and NOTE blocks', () => {
    const vtt = `WEBVTT\n\nNOTE ignore this\n\n00:10.000 --> 00:14.500 align:center\nBinary search cue`;
    const cues = parseSubtitleText(vtt);
    expect(cues).toHaveLength(1);
    expect(cues[0].start).toBe(10);
    expect(cues[0].end).toBe(14.5);
    expect(cues[0].text).toBe('Binary search cue');
  });

  it('finds active cue with timing sync offset accurately', () => {
    const cues = parseSubtitleText(`1\n00:00:05,000 --> 00:00:08,000\nTarget cue`);
    expect(findActiveCue(cues, 6.0, 0)?.text).toBe('Target cue');
    expect(findActiveCue(cues, 4.5, 0)).toBeNull();
    // With -1.0s offset, cue shifts earlier by 1s (active at 4.5s)
    expect(findActiveCue(cues, 4.5, -1.0)?.text).toBe('Target cue');
  });

  it('preserves math inequalities and handles overlapping subtitle cues', () => {
    const srt = `1\n00:00:00,000 --> 00:00:10,000\nCheck if a < b && c > d in C++\n\n2\n00:00:03,000 --> 00:00:05,000\n<i>Side note</i>`;
    const cues = parseSubtitleText(srt);
    expect(cues[0].text).toBe('Check if a < b && c > d in C++');
    expect(cues[1].text).toBe('Side note');
    // At t=7s (after cue 2 ended), cue 1 must still be found!
    expect(findActiveCue(cues, 7.0, 0)?.text).toBe('Check if a < b && c > d in C++');
  });

  it('exports full course to Obsidian Markdown with YAML frontmatter and notes', () => {
    const playlist: Playlist = {
      id: 'pl-1',
      name: 'Algorithms',
      description: 'Core DSA',
      accentColor: '#4452ff',
      createdAt: '2026-12-01T00:00:00.000Z',
      videos: [
        {
          id: 'v-1',
          title: 'Lecture 1',
          folder: 'Videos',
          sourceType: 'local',
          src: '/v1.mp4',
          duration: 600,
          lastPosition: 0,
          completed: false,
          watchTime: 0,
          subtitleTracks: [],
          chapters: [{ id: 'ch-1', title: 'Intro', start: 0, end: 60 }],
          notesMarkdown: '## Custom Derivation\nTime complexity is O(n log n).',
          addedAt: '2026-12-01T00:00:00.000Z',
        },
      ],
    };
    const bookmarks: Bookmark[] = [
      { id: 'b-1', playlistId: 'pl-1', videoId: 'v-1', timestamp: 12, title: 'Key Rule', note: 'Remember base case', tag: 'important', createdAt: '2026-12-01T00:00:00.000Z' },
    ];
    const flashcards: Flashcard[] = [
      { id: 'fc-1', playlistId: 'pl-1', videoId: 'v-1', timestamp: 12, front: 'Merge sort complexity?', back: 'O(n log n)', status: 'new', reviews: 0, createdAt: '2026-12-01T00:00:00.000Z' },
    ];
    const md = exportCourseToObsidianMarkdown(playlist, bookmarks, flashcards);
    expect(md).toContain('---');
    expect(md).toContain('tags: [video-notes, smart-video-player]');
    expect(md).toContain('### Chapters');
    expect(md).toContain('### Study Notebook');
    expect(md).toContain('Time complexity is O(n log n).');
    expect(md).toContain('### Timestamped Notes');
    expect(md).toContain('### Active-Recall Flashcards');
  });
});
