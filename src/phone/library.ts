import type { PhoneEntry } from './files';

/** A folder of the phone with videos in it, as the student sees it. */
export interface PhoneShelf {
  uri: string;
  name: string;
  /** Where it is, for example `Movies` */
  place: string;
  videos: number;
  seconds: number;
  /** One of its videos, for the picture */
  first: string;
  /** The chapters of a course. Empty when all videos lie in one folder. */
  chapters: PhoneShelf[];
}

interface Folder {
  name: string;
  path: string;
  files: PhoneEntry[];
  folders: Map<string, Folder>;
}

const byName = new Intl.Collator('en', { numeric: true }).compare;
/** Every phone has these folders. What lies in them does not belong together. */
const PLACES = /^(android|bluetooth|dcim|documents|downloads?|movies|music|pictures|telegram|videos?|whatsapp)\/$/i;

const everythingIn = (folder: Folder): PhoneEntry[] => [...folder.files, ...[...folder.folders.values()].flatMap(everythingIn)];

/** A folder with chapters. The folders of other apps are only long ways to one folder with videos. */
const isCourse = ({ path, files, folders }: Folder) =>
  (files.length > 0 ? 1 : 0) + folders.size > 1 && !PLACES.test(path) && !path.startsWith('Android/');

function shelfOf({ name, path, folders }: Folder, files: PhoneEntry[], chapters: PhoneShelf[] = []): PhoneShelf {
  return {
    // With a star, it means only the videos right in this place, and not in its folders
    uri: `library:${path}${chapters.length === 0 && folders.size > 0 ? '*' : ''}`,
    name: name || 'This phone',
    place: path.split('/').slice(0, -2).join(' / '),
    videos: files.length,
    seconds: files.reduce((sum, file) => sum + (file.seconds ?? 0), 0),
    first: files.reduce((a, b) => (byName(b.path, a.path) < 0 ? b : a)).uri,
    chapters,
  };
}

const shelvesIn = (folder: Folder): PhoneShelf[] => [
  ...(folder.files.length > 0 ? [shelfOf(folder, folder.files)] : []),
  ...[...folder.folders.values()]
    .sort((a, b) => byName(a.name, b.name))
    .flatMap((inside) => (isCourse(inside) ? [shelfOf(inside, everythingIn(inside), shelvesIn(inside))] : shelvesIn(inside))),
];

/** All folders with videos. A folder with chapters in it is one course. */
export function shelvesOf(entries: PhoneEntry[]): PhoneShelf[] {
  const root: Folder = { name: '', path: '', files: [], folders: new Map() };
  for (const entry of entries) {
    let folder = root;
    for (const name of entry.path.split('/').slice(0, -1)) {
      let inside = folder.folders.get(name);
      if (!inside) folder.folders.set(name, (inside = { name, path: `${folder.path}${name}/`, files: [], folders: new Map() }));
      folder = inside;
    }
    folder.files.push(entry);
  }
  // Courses are long, and clips from a chat are short
  return shelvesIn(root).sort((a, b) => b.seconds - a.seconds);
}
