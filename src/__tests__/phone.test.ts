import { describe, expect, it, vi } from 'vitest';
import type { PhoneEntry } from '../phone/files';
import { shelvesOf } from '../phone/library';

vi.mock('../phone/bridge', () => ({ isApp: true, ask: vi.fn(), tell: vi.fn(), onPhone: vi.fn() }));

const video = (path: string, seconds = 600): PhoneEntry => ({
  uri: `content://media/external/video/media/${path.length}${path.charCodeAt(path.length - 5)}`,
  name: path.split('/').pop()!,
  path,
  size: 1000,
  modified: 1,
  type: 'video/mp4',
  seconds,
});
const names = (paths: string[]) => shelvesOf(paths.map((path) => video(path))).map(({ name }) => name);

describe('folders with videos on a phone', () => {
  it('a folder with chapters is one course, and each chapter can be taken alone', () => {
    const [course] = shelvesOf([
      video('Movies/SSC Maths/Ch 10/01.mp4'),
      video('Movies/SSC Maths/Ch 2/01.mp4'),
      video('Movies/SSC Maths/Ch 2/02.mp4'),
      video('Movies/SSC Maths/Start here.mp4'),
    ]);
    expect(course).toMatchObject({ uri: 'library:Movies/SSC Maths/', name: 'SSC Maths', place: 'Movies', videos: 4, seconds: 2400 });
    expect(course.chapters.map(({ uri, videos }) => [uri, videos])).toEqual([
      ['library:Movies/SSC Maths/*', 1],
      ['library:Movies/SSC Maths/Ch 2/', 2],
      ['library:Movies/SSC Maths/Ch 10/', 1],
    ]);
  });
  it('what lies in the downloads does not belong together', () => {
    const shelves = shelvesOf([video('Download/clip.mp4', 30), video('Download/English/01.mp4'), video('Download/Maths/01.mp4', 900)]);
    expect(shelves.map(({ uri, chapters }) => [uri, chapters.length])).toEqual([
      ['library:Download/Maths/', 0],
      ['library:Download/English/', 0],
      ['library:Download/*', 0],
    ]);
  });
  it('finds courses outside of the usual folders, and the folders of other apps one by one', () => {
    expect(names(['My Course/A/1.mp4', 'My Course/B/1.mp4'])).toEqual(['My Course']);
    expect(
      names(['Android/media/com.whatsapp/WhatsApp/Media/WhatsApp Video/1.mp4', 'Android/media/com.whatsapp/WhatsApp/Media/WhatsApp Video/Sent/2.mp4'])
    ).toEqual(['WhatsApp Video', 'Sent']);
    expect(names(['loose.mp4'])).toEqual(['This phone']);
    expect(names([])).toEqual([]);
  });
});
