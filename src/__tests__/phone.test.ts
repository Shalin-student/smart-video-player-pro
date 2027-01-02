import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { addressOfFile, forWorker, pack, PhoneEntry, PhoneFile, PhoneFileHandle, PhoneFolder, sortIntoFolders, unpack } from '../phone/files';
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

describe('files of the phone in place of files of a browser', () => {
  const entries = [video('02.mp4'), video('Ch 1/01.mp4'), video('Ch 1/Extra/03.mp4')];

  it('are walked through folder by folder', async () => {
    const walk = async (folder: PhoneFolder, path = ''): Promise<string[]> => {
      const found: string[] = [];
      for await (const [name, child] of folder.entries())
        found.push(...(child instanceof PhoneFolder ? await walk(child, `${path}${name}/`) : [path + name]));
      return found;
    };
    expect(await walk(new PhoneFolder('library:Movies/', 'Movies', sortIntoFolders(entries, 'library:Movies/')))).toEqual([
      '02.mp4',
      'Ch 1/01.mp4',
      'Ch 1/Extra/03.mp4',
    ]);
  });
  it('are kept as a few words, and come back from them', () => {
    const file = new PhoneFileHandle(entries[0], true);
    const kept = structuredClone(pack(file as unknown as FileSystemHandle));
    expect(kept).toEqual({ phone: 'file', entry: entries[0] });
    expect(unpack(kept)).toBeInstanceOf(PhoneFileHandle);
    const folder = unpack(structuredClone(pack(new PhoneFolder('content://tree/1', 'Maths') as unknown as FileSystemHandle)));
    expect(folder).toMatchObject({ uri: 'content://tree/1', name: 'Maths', kind: 'directory' });
    expect(unpack(undefined)).toBeUndefined();
  });
  it('have an address that is read in place', () => {
    vi.stubGlobal('location', { origin: 'https://app.test' });
    vi.stubGlobal('window', { location: { origin: 'https://app.test' } });
    const file = new PhoneFile({ ...entries[0], uri: 'content://media/42?ü', name: 'गणित 01.mp4' });
    expect(file.size).toBe(1000);
    const [, , , kind, key, name] = addressOfFile(file).split('/');
    expect(kind).toBe('~file');
    expect(Buffer.from(key, 'base64url').toString()).toBe('content://media/42?ü');
    expect(decodeURIComponent(name)).toBe('गणित 01.mp4');
    expect(forWorker(file)).toEqual({ url: file.url, size: 1000 });
    vi.unstubAllGlobals();
  });
});

it('the website tells about the same version as the one in android/', () => {
  const newest = JSON.parse(readFileSync('public/android.json', 'utf8')) as { code: number; version: string };
  const build = readFileSync('android/app/build.gradle.kts', 'utf8');
  expect(build).toContain(`versionCode = ${newest.code}\n`);
  expect(build).toContain(`versionName = "${newest.version}"`);
});
