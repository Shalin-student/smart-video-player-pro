import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { hasNoEnd, whyItFails } from '../lib/damage';
import { isHidden, isSubtitleFile, isVideoFile } from '../utils/format';

const lecture = readFileSync('e2e/lectures/03 Teacher.mp4');
const blob = (...parts: BlobPart[]) => new Blob(parts);
const title = async (file: Blob | null, second: number | null = null) => (await whyItFails(file, second)).title;

describe('a file that does not play', () => {
  it('says what is wrong with it', async () => {
    expect(await title(blob())).toBe('This file is empty');
    expect(await title(blob('<!doctype html><title>404</title>'))).toBe('There is no video in this file');
    expect(await title(blob(new Uint8Array(4096)))).toBe('There is no video in this file');
    expect(await title(blob(lecture.subarray(0, lecture.length / 2)))).toBe('The end of this file is missing');
    // The file itself is fine: this browser does not know its format
    expect(await title(blob(lecture))).toBe('This video cannot play here');
    expect(await title(blob(new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0, 0, 0, 0, 0, 0])))).toBe('This video cannot play here');
    expect(await title(null)).toBe('This video cannot play here');
    // It played, and stopped in the middle
    expect(await whyItFails(blob(lecture), 962)).toMatchObject({ title: 'This file is damaged', text: expect.stringContaining('after 16:02') });
  });

  it('knows a download without its end, and nothing else', async () => {
    for (const part of [0.1, 0.5, 0.99]) expect(await hasNoEnd(blob(lecture.subarray(0, Math.round(lecture.length * part))))).toBe(true);
    expect(await hasNoEnd(blob(lecture))).toBe(false);
    // A recording of a screen: a last box that goes on to the end, and boxes with a long length
    const box = (name: string, length: number) => {
      const bytes = new DataView(new ArrayBuffer(16));
      bytes.setUint32(0, length);
      [...name].forEach((letter, i) => bytes.setUint8(4 + i, letter.charCodeAt(0)));
      bytes.setBigUint64(8, 16n);
      return bytes.buffer;
    };
    expect(await hasNoEnd(blob(box('ftyp', 16), box('moov', 1), box('mdat', 0), 'any number of bytes'))).toBe(false);
    expect(await hasNoEnd(blob(box('ftyp', 16), box('mdat', 0), 'any number of bytes'))).toBe(true);
    expect(await hasNoEnd(blob('RIFF1234AVI LIST'))).toBe(false);
  });
});

describe('hidden files of the system', () => {
  const file = (path: string) => {
    const made = new File([''], path.split('/').at(-1)!, { type: '' });
    Object.defineProperty(made, 'webkitRelativePath', { value: path.includes('/') ? path : '' });
    return made;
  };

  it('are no lectures', () => {
    for (const path of ['01 Ratio.mp4', 'Maths/01 Ratio.mp4', 'Maths/Ch. 1/01 Ratio.mkv', '.my-course/01 Ratio.mp4'])
      expect(isVideoFile(file(path)), path).toBe(true);
    for (const path of ['._01 Ratio.mp4', '.trashed-1767-01 Ratio.mp4', 'Maths/.Trash-1000/01 Ratio.mp4', 'USB/$RECYCLE.BIN/$RX3.mp4'])
      expect(isVideoFile(file(path)), path).toBe(false);
    expect(isSubtitleFile(file('01 Ratio.srt'))).toBe(true);
    expect(isSubtitleFile(file('Maths/._01 Ratio.srt'))).toBe(false);
    expect(['$RECYCLE.BIN', 'System Volume Information', '.Trashes', 'Chapter 1', '...and more'].filter(isHidden)).toHaveLength(4);
  });
});
