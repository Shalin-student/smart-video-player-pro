import { describe, expect, it } from 'vitest';
import { FoundFile, normalizeFolder, planFolderRelink, planPickedRelink } from '../lib/relink';
import { VideoItem } from '../types/player';

const v = (id: string, title: string, folder: string, extra: Partial<VideoItem> = {}): VideoItem => ({
  id,
  title,
  folder,
  sourceType: 'local',
  src: '',
  duration: 0,
  lastPosition: 0,
  completed: false,
  watchTime: 0,
  subtitleTracks: [],
  chapters: [],
  addedAt: '2026-01-01T00:00:00.000Z',
  isEphemeral: true,
  ...extra,
});
const f = (name: string, folder: string | null, size = 1, lastModified = 1): FoundFile => ({
  file: new File([new Uint8Array(size)], name, { type: 'video/mp4', lastModified }),
  folder,
});
const ids = (l: { videoId: string }[]) => l.map((x) => x.videoId);

describe('planFolderRelink', () => {
  it('connects by folder and name, even when the size changed', () => {
    const p = planFolderRelink([v('a', '01 A', 'Maths', { fileSize: 5 })], [f('01 A.mp4', 'Maths', 9)]);
    expect(ids(p.links)).toEqual(['a']);
    expect(p.newFiles).toEqual([]);
    expect(p.notFound).toEqual([]);
  });
  it('treats "A / B" and "A/B" as the same folder and ignores upper and lower case', () => {
    expect(normalizeFolder('Maths / Ch 1')).toBe(normalizeFolder('maths/ch 1'));
    expect(ids(planFolderRelink([v('a', 'X', 'Maths / Ch 1')], [f('x.MP4', 'maths/ch 1')]).links)).toEqual([
      'a',
    ]);
  });
  it('same names in two folders go to the right lectures', () => {
    const a = f('Lecture 1.mp4', 'Maths', 3),
      b = f('Lecture 1.mp4', 'English', 4);
    const p = planFolderRelink([v('m', 'Lecture 1', 'Maths'), v('e', 'Lecture 1', 'English')], [b, a]);
    expect(p.links.find((l) => l.videoId === 'm')?.found).toBe(a);
    expect(p.links.find((l) => l.videoId === 'e')?.found).toBe(b);
  });
  it('a wrong folder is never connected silently', () => {
    const p = planFolderRelink(
      [v('m', 'Lecture 1', 'Maths', { fileSize: 3 })],
      [f('Lecture 1.mp4', 'English', 4)]
    );
    expect(p.links).toEqual([]);
    expect(p.recognized).toBe(0);
    expect(p.notFound).toEqual(['m']);
    expect(p.unclear).toHaveLength(1);
    expect(p.newFiles).toEqual([]);
  });
  it('a moved file with the same name and size is connected', () => {
    expect(
      ids(planFolderRelink([v('m', 'L', 'Old', { fileSize: 7 })], [f('L.mp4', 'New/Place', 7)]).links)
    ).toEqual(['m']);
  });
  it('mp4 and webm with one name: the size decides, otherwise nothing is guessed', () => {
    const files = [f('01 A.mp4', 'M', 3), f('01 A.webm', 'M', 4)];
    const sized = planFolderRelink([v('a', '01 A', 'M', { fileSize: 4 })], files);
    expect(sized.links[0].found.file.name).toBe('01 A.webm');
    const unsized = planFolderRelink([v('a', '01 A', 'M')], files);
    expect(unsized.links).toEqual([]);
    expect(unsized.notFound).toEqual(['a']);
    expect(unsized.unclear).toHaveLength(2);
    expect(unsized.newFiles).toEqual([]);
  });
  it('one file and two lectures with that name: nothing is guessed', () => {
    const p = planFolderRelink([v('a', 'L', 'X'), v('b', 'L', 'Y')], [f('L.mp4', 'Z', 3)]);
    expect([p.links.length, p.unclear.length, p.newFiles.length]).toEqual([0, 1, 0]);
  });
  it('old duplicates share one file', () => {
    expect(ids(planFolderRelink([v('a', 'L', 'M'), v('b', 'L', 'M')], [f('L.mp4', 'M')]).links)).toEqual([
      'a',
      'b',
    ]);
  });
  it('connected lectures, links and YouTube are left alone, and their files are not "new"', () => {
    const p = planFolderRelink(
      [
        v('c', 'Done', 'Local Imports', { isEphemeral: false, fileSize: 6 }),
        v('y', 'Yt', 'x', { sourceType: 'youtube', isEphemeral: false }),
      ],
      [f('Done.mp4', 'Maths', 6), f('New.mp4', 'Maths', 2)]
    );
    expect(p.links).toEqual([]);
    expect(p.recognized).toBe(1);
    expect(p.notFound).toEqual([]);
    expect(p.newFiles.map((x) => x.file.name)).toEqual(['New.mp4']);
  });
  it('a parent and a child folder do not list one new file twice', () => {
    expect(
      planFolderRelink([], [f('N.mp4', 'Maths', 2, 5), f('N.mp4', 'Maths/Ch1', 2, 5)]).newFiles
    ).toHaveLength(1);
  });
});

describe('planPickedRelink', () => {
  it('one name, one lecture: connect it, whatever the size', () => {
    expect(ids(planPickedRelink([v('a', 'L', 'M', { fileSize: 9 })], [f('L.mp4', null, 2)]).links)).toEqual([
      'a',
    ]);
  });
  it('two lectures with one name: the size decides', () => {
    const p = planPickedRelink(
      [v('m', 'L', 'Maths', { fileSize: 3 }), v('e', 'L', 'English', { fileSize: 4 })],
      [f('L.mp4', null, 4), f('L.mp4', null, 3)]
    );
    expect(p.links.map((l) => [l.videoId, l.found.file.size]).sort()).toEqual([
      ['e', 4],
      ['m', 3],
    ]);
    expect(p.newFiles).toEqual([]);
  });
  it('without a size the open lecture gets the single file, and two files are not guessed', () => {
    const vids = [v('m', 'L', 'Maths'), v('e', 'L', 'English')];
    expect(ids(planPickedRelink(vids, [f('L.mp4', null)], 'e').links)).toEqual(['e']);
    const two = planPickedRelink(vids, [f('L.mp4', null, 1), f('L.mp4', null, 2)], 'e');
    expect(two.links).toEqual([]);
    expect(two.unclear).toHaveLength(2);
    expect(two.newFiles).toEqual([]);
  });
  it('unknown names are added in the picked order', () => {
    expect(
      planPickedRelink([], [f('b.mp4', null), f('a.mp4', null)]).newFiles.map((x) => x.file.name)
    ).toEqual(['b.mp4', 'a.mp4']);
  });
});
