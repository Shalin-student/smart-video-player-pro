import type { PhoneEntry } from './files';

/** A folder of the phone with videos in it, as the student sees it. */
export interface PhoneShelf {
  uri: string;
  name: string;
  /** Where it is, for example `Movies` */
  place: string;
  videos: number;
  /** More than one: a course with chapters */
  chapters: number;
  seconds: number;
  /** One of its videos, for the picture */
  first: string;
}

interface Node {
  name: string;
  path: string;
  files: PhoneEntry[];
  folders: Map<string, Node>;
}

const LIBRARY = 'library:';
const byName = new Intl.Collator('en', { numeric: true }).compare;

/** All folders with videos. A folder with chapters in it is one course, but a place like `Download` is not. */
export function shelvesOf(entries: PhoneEntry[]): PhoneShelf[] {
  const root: Node = { name: '', path: '', files: [], folders: new Map() };
  for (const entry of entries) {
    let node = root;
    for (const name of entry.path.split('/').slice(0, -1)) {
      let next = node.folders.get(name);
      if (!next) node.folders.set(name, (next = { name, path: `${node.path}${name}/`, files: [], folders: new Map() }));
      node = next;
    }
    node.files.push(entry);
  }

  const shelves: PhoneShelf[] = [];
  const everything = (node: Node): PhoneEntry[] => [...node.files, ...[...node.folders.values()].flatMap(everything)];
  const chaptersIn = (node: Node): number =>
    (node.files.length > 0 ? 1 : 0) + [...node.folders.values()].reduce((sum, inside) => sum + chaptersIn(inside), 0);
  const add = (node: Node, files: PhoneEntry[], chapters: number) => {
    const first = [...files].sort((a, b) => byName(a.path, b.path))[0];
    shelves.push({
      // With a star, it means only the videos right in this place, and not in its folders
      uri: `${LIBRARY}${node.path}${chapters === 1 && node.folders.size > 0 ? '*' : ''}`,
      name: node.name || 'This phone',
      place: node.path.split('/').slice(0, -2).join(' / '),
      videos: files.length,
      chapters,
      seconds: files.reduce((sum, file) => sum + (file.seconds ?? 0), 0),
      first: first.uri,
    });
  };
  const walk = (node: Node, depth: number) => {
    const chapters = chaptersIn(node);
    if (depth >= 2 && chapters > 1) return add(node, everything(node), chapters);
    if (node.files.length > 0) add(node, node.files, 1);
    for (const inside of node.folders.values()) walk(inside, depth + 1);
  };
  walk(root, 0);
  // Courses are long, and clips from a chat are short
  return shelves.sort((a, b) => b.seconds - a.seconds);
}
