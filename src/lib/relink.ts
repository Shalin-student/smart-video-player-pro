import { VideoItem } from '../types/player';
import { naturalCompare, stripExtension } from '../utils/format';

/** One video file found on disk. `folder` is null when the browser does not tell us the folder. */
export interface FoundFile {
  file: File;
  folder: string | null;
  handle?: FileSystemFileHandle;
}

export interface RelinkPair {
  videoId: string;
  found: FoundFile;
}

export interface FolderPlan {
  /** Safe to connect now. */
  links: RelinkPair[];
  /** How many lectures have a file here, connected ones included. 0 means: probably the wrong folder. */
  recognized: number;
  /** Missing lectures without a certain file. */
  notFound: string[];
  /** Files with the name of such a lecture, but the pair is not certain. Never connect or add these. */
  unclear: FoundFile[];
  /** Files that belong to no lecture of this playlist. Never add them without a click. */
  newFiles: FoundFile[];
}

export function normalizeTitle(name: string): string {
  return name.normalize('NFC').trim().toLowerCase();
}

export function normalizeFolder(folder: string): string {
  return folder
    .normalize('NFC')
    .toLowerCase()
    .split(/[\\/]/)
    .map((part) => part.trim())
    .filter(Boolean)
    .join('/');
}

const titleOf = (f: FoundFile) => normalizeTitle(stripExtension(f.file.name));
const isMissing = (v: VideoItem) => v.sourceType === 'local' && Boolean(v.isEphemeral);
const sameSize = (v: VideoItem, f: FoundFile) => Boolean(v.fileSize) && v.fileSize === f.file.size;
const fingerprintOf = (f: FoundFile) => `${f.file.name}|${f.file.size}|${f.file.lastModified}`;

/** Pure function. Decides which file belongs to which lecture. It never changes the playlist. */
export function planFolderRelink(videos: VideoItem[], files: FoundFile[]): FolderPlan {
  const locals = videos.filter((v) => v.sourceType === 'local');
  const byTitle = new Map<string, FoundFile[]>();
  for (const f of files) byTitle.set(titleOf(f), [...(byTitle.get(titleOf(f)) ?? []), f]);

  const used = new Set<FoundFile>();
  const matched = new Set<string>();
  const links: RelinkPair[] = [];
  const take = (v: VideoItem, f: FoundFile) => {
    used.add(f);
    matched.add(v.id);
    if (isMissing(v)) links.push({ videoId: v.id, found: f });
  };

  // Rule 1: same folder and same name. Two lectures may share one file (old duplicates).
  for (const v of locals) {
    const folder = normalizeFolder(v.folder);
    const same = (byTitle.get(normalizeTitle(v.title)) ?? []).filter(
      (f) => f.folder !== null && normalizeFolder(f.folder) === folder
    );
    const sized = same.filter((f) => sameSize(v, f));
    if (same.length === 1) take(v, same[0]);
    else if (sized.length === 1) take(v, sized[0]);
  }

  // Rule 2: the folder is different. The name and the size must fit, with one file and one lecture only.
  const rest = locals.filter((v) => !matched.has(v.id));
  for (const v of rest) {
    const title = normalizeTitle(v.title);
    const sized = (byTitle.get(title) ?? []).filter((f) => !used.has(f) && sameSize(v, f));
    const rivals = rest.filter((o) => normalizeTitle(o.title) === title && o.fileSize === v.fileSize);
    if (sized.length === 1 && rivals.length === 1) take(v, sized[0]);
  }

  // Everything else stays as it is. Never guess.
  const open = locals.filter((v) => !matched.has(v.id));
  const doubtful = new Set(
    open.filter((v) => isMissing(v) || !v.fileSize).map((v) => normalizeTitle(v.title))
  );
  const seen = new Set([...used].map(fingerprintOf));
  const unclear: FoundFile[] = [];
  const newFiles: FoundFile[] = [];
  for (const f of files) {
    if (used.has(f) || seen.has(fingerprintOf(f))) continue;
    seen.add(fingerprintOf(f));
    (doubtful.has(titleOf(f)) ? unclear : newFiles).push(f);
  }
  newFiles.sort(
    (a, b) => naturalCompare(a.folder ?? '', b.folder ?? '') || naturalCompare(a.file.name, b.file.name)
  );
  return {
    links,
    recognized: matched.size,
    notFound: open.filter(isMissing).map((v) => v.id),
    unclear,
    newFiles,
  };
}

export interface PickedPlan {
  links: RelinkPair[];
  /** Same name as more than one missing lecture. Do not guess and do not add. */
  unclear: FoundFile[];
  newFiles: FoundFile[];
}

/** For "Pick Video Files" and drag and drop. The student chose these files on purpose. */
export function planPickedRelink(videos: VideoItem[], files: FoundFile[], openVideoId?: string): PickedPlan {
  const links: RelinkPair[] = [];
  const unclear: FoundFile[] = [];
  const newFiles: FoundFile[] = [];
  const groups = new Map<string, FoundFile[]>();
  for (const f of files) groups.set(titleOf(f), [...(groups.get(titleOf(f)) ?? []), f]);

  for (const [title, group] of groups) {
    let lectures = videos.filter((v) => isMissing(v) && normalizeTitle(v.title) === title);
    let left = [...group];
    const link = (v: VideoItem, f: FoundFile) => {
      links.push({ videoId: v.id, found: f });
      lectures = lectures.filter((x) => x.id !== v.id);
      left = left.filter((x) => x !== f);
    };
    if (lectures.length === 0) {
      newFiles.push(...left);
      continue;
    }
    for (const v of [...lectures]) {
      const exact = left.filter(
        (f) => f.folder !== null && normalizeFolder(f.folder) === normalizeFolder(v.folder)
      );
      if (exact.length === 1) link(v, exact[0]);
    }
    for (const v of [...lectures]) {
      const sized = left.filter((f) => sameSize(v, f));
      const rivals = lectures.filter((o) => o.fileSize === v.fileSize);
      if (sized.length === 1 && rivals.length === 1) link(v, sized[0]);
    }
    if (left.length === 1 && lectures.length > 0) {
      const open = lectures.find((v) => v.id === openVideoId);
      if (lectures.length === 1) link(lectures[0], left[0]);
      else if (open) link(open, left[0]);
    }
    if (lectures.length > 0) unclear.push(...left);
    else newFiles.push(...left);
  }
  const order = new Map(files.map((f, i) => [f, i]));
  newFiles.sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0));
  return { links, unclear, newFiles };
}
