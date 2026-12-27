import { describe, expect, it } from 'vitest';
import { VideoItem } from '../types/player';
import { parseAndMatchSubtitleEntries, parseSubtitleFilename } from '../lib/subtitleMatcher';
import { findNextCue, parseSubtitleText } from '../utils/subtitles';

function makeVideo(id: string, title: string, folder = 'SSC Maths'): VideoItem {
  return {
    id,
    title,
    folder,
    sourceType: 'local',
    src: '',
    duration: 600,
    lastPosition: 0,
    completed: false,
    watchTime: 0,
    subtitleTracks: [],
    chapters: [],
    addedAt: '2026-12-27T00:00:00.000Z',
  };
}

describe('parseSubtitleFilename', () => {
  it('strips yt-dlp & Whisper language/auto suffixes and builds human-readable labels', () => {
    const enAuto = parseSubtitleFilename('001 - Simplification Basics.en-orig.vtt');
    expect(enAuto.cleanStem).toBe('001 - Simplification Basics');
    expect(enAuto.langCode).toBe('en');
    expect(enAuto.trackLabel).toBe('English (Auto)');
    expect(enAuto.lectureNumber).toBe(1);

    const hi = parseSubtitleFilename('002 - Ratio and Proportion.hi.srt');
    expect(hi.cleanStem).toBe('002 - Ratio and Proportion');
    expect(hi.langCode).toBe('hi');
    expect(hi.trackLabel).toContain('Hindi');
    expect(hi.lectureNumber).toBe(2);

    const gu = parseSubtitleFilename('Lecture 03 - Percentage [Gujarati].vtt');
    expect(gu.cleanStem).toBe('Lecture 03 - Percentage');
    expect(gu.lectureNumber).toBe(3);
    expect(gu.trackLabel).toContain('Gujarati');
  });
});

describe('parseSubtitleText (YouTube Karaoke WebVTT & Math Safety)', () => {
  it('strips inline <00:00:01.400> VTT word timestamps and roll-up duplicates while preserving math inequalities', () => {
    const ytVtt = `WEBVTT
Kind: captions
Language: en

00:00:01.000 --> 00:00:03.200 align:start position:0%
Hello<00:00:01.400><c> friends</c><00:00:01.900><c.colorE5E5E5> check a &lt; b</c>

00:00:03.200 --> 00:00:03.210 align:start position:0%
Hello friends check a &lt; b

00:00:03.210 --> 00:00:06.000 align:start position:0%
Hello friends check a &lt; b
Now<00:00:04.000><c> solve x &gt; 5</c>`;

    const cues = parseSubtitleText(ytVtt);
    expect(cues).toHaveLength(2);
    expect(cues[0].text).toBe('Hello friends check a < b');
    expect(cues[1].text).toBe('Now solve x > 5');
    expect(findNextCue(cues, 0.2)?.text).toBe('Hello friends check a < b');
    expect(findNextCue(cues, 3.205)?.text).toBe('Now solve x > 5');
  });
});

describe('parseAndMatchSubtitleEntries (Bulk Playlist Folder Matching)', () => {
  it('matches an entire folder of multi-language .vtt and .srt files across all playlist videos without duplicating on re-import', async () => {
    const videos: VideoItem[] = [
      makeVideo('v1', '001 - Simplification Basics'),
      makeVideo('v2', '002 - Ratio and Proportion'),
      makeVideo('v3', '003 - Percentage Tricks'),
      makeVideo('v4', '004 - Geometry Mensuration'),
    ];

    const sampleSrt = (line: string) => `1\n00:00:01,000 --> 00:00:04,000\n${line}\n`;
    const sampleVtt = (line: string) => `WEBVTT\n\n00:00:01.000 --> 00:00:04.000\n${line}\n`;

    const entries = [
      { file: new File([sampleVtt('Welcome to simplification')], '001 - Simplification Basics.en.vtt'), folder: 'Subs' },
      { file: new File([sampleSrt('सरलीकरण में स्वागत है')], '001 - Simplification Basics.hi.srt'), folder: 'Subs' },
      { file: new File([sampleVtt('Ratio a:b tricks')], '002 - Ratio and Proportion.en-orig.vtt'), folder: 'Subs' },
      { file: new File([sampleSrt('Percentage 25% = 1/4')], '003.srt'), folder: 'Subs' },
      { file: new File([sampleVtt('Area and perimeter formulas')], '004 - Geometry Mensuration Notes.vtt'), folder: 'Subs' },
      { file: new File([sampleSrt('Unrelated lecture 99')], '099 - Completely Different Course.srt'), folder: 'Subs' },
    ];

    const firstPass = await parseAndMatchSubtitleEntries(videos, entries);
    expect(firstPass.matchedTracksCount).toBe(5);
    expect(firstPass.matchedVideosCount).toBe(4);
    expect(firstPass.unmatchedFileNames).toEqual(['099 - Completely Different Course.srt']);

    expect(firstPass.updatedVideos[0].subtitleTracks).toHaveLength(2);
    expect(firstPass.updatedVideos[0].subtitleTracks.map((t) => t.lang)).toEqual(['en', 'hi']);
    expect(firstPass.updatedVideos[1].subtitleTracks[0].label).toBe('English (Auto)');
    expect(firstPass.updatedVideos[2].subtitleTracks[0].cues[0].text).toContain('25%');
    expect(firstPass.updatedVideos[3].subtitleTracks).toHaveLength(1);

    // Re-importing the exact same folder updates in-place instead of creating duplicate tracks!
    const secondPass = await parseAndMatchSubtitleEntries(firstPass.updatedVideos, entries);
    expect(secondPass.updatedVideos[0].subtitleTracks).toHaveLength(2);
    expect(secondPass.updatedVideos[1].subtitleTracks).toHaveLength(1);
  });
});
