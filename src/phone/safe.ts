import { FOLDERS } from '../lib/fsHandles';
import type { LoadResult, PersistedState } from '../lib/idbStore';
import { onlyPlaybackChanged } from '../lib/liveProgress';
import { FILES } from '../lib/mediaVault';
import { ask } from './bridge';
import { type KeptDraft, unsavedDrafts, waitingDrafts } from './drafts';

/*
 * When a phone is almost full, Android may delete the databases of a page without asking anybody. For a student, that would be all of
 * his notebooks. So whenever he leaves the app, it gives Android a second copy, which is a normal file of this app (Safe.kt): his
 * library, and where his folders are. Never a video. A second file has the notebooks that he is still writing.
 */

interface Place {
  open: () => Promise<IDBDatabase>;
  store: string;
}
type Entry = [key: IDBValidKey, value: unknown];
interface Content {
  library: { state: PersistedState; folders: Entry[]; files: Entry[] };
  drafts: KeptDraft[];
}

/** What is in the safe, in a few words. They lie in localStorage, which Android leaves alone. */
const NOTE = 'svpp-safe';
const NOTHING = { savedAt: 0, folders: 0, files: 0, drafts: 0 };
function readNote(): typeof NOTHING {
  try {
    return { ...NOTHING, ...(JSON.parse(localStorage.getItem(NOTE) ?? '{}') as Partial<typeof NOTHING>) };
  } catch {
    return NOTHING;
  }
}
const note = (change: Partial<typeof NOTHING>) => localStorage.setItem(NOTE, JSON.stringify({ ...readNote(), ...change }));

/* ---------- The databases ---------- */

const answer = <T>(question: IDBRequest<T>) =>
  new Promise<T>((done, fail) => {
    question.onsuccess = () => done(question.result);
    question.onerror = () => fail(question.error);
  });
const look = async ({ open, store }: Place) => (await open()).transaction(store).objectStore(store);

async function readAll(place: Place): Promise<Entry[]> {
  const store = await look(place);
  const [keys, values] = await Promise.all([answer(store.getAllKeys()), answer(store.getAll())]);
  return keys.map((key, i) => [key, values[i]]);
}

/** Only what is missing. What is there is newer. */
async function putBack(place: Place, entries: Entry[]): Promise<void> {
  const known = new Set(await answer((await look(place)).getAllKeys()));
  const task = (await place.open()).transaction(place.store, 'readwrite');
  for (const [key, value] of entries) if (!known.has(key)) task.objectStore(place.store).put(value, key);
  await new Promise((done) => (task.oncomplete = task.onabort = done));
}

/* ---------- The files of Android ---------- */

/** One message must not be too large. */
const PART = 400_000;

async function write<K extends keyof Content>(name: K, content: Content[K]): Promise<void> {
  const text = JSON.stringify(content);
  await ask('keepBegin', { name });
  for (let at = 0; at < text.length;) {
    let end = Math.min(at + PART, text.length);
    // Some signs, like 🔥, are two letters for JavaScript. They stay together
    if (end < text.length && /[\uD800-\uDBFF]/.test(text[end - 1])) end -= 1;
    await ask('keepPart', { text: text.slice(at, end) });
    at = end;
  }
  await ask('keepEnd');
}

async function read<K extends keyof Content>(name: K): Promise<Content[K] | null> {
  const file = await fetch(`/~safe/${name}`);
  return file.ok ? ((await file.json()) as Content[K]) : null;
}

/* ---------- Filling it ---------- */

let last: PersistedState | null = null;
async function keepLibrary(state: PersistedState): Promise<void> {
  const [folders, files] = await Promise.all([readAll(FOLDERS), readAll(FILES)]);
  const before = readNote();
  // How far he has watched is in localStorage too
  if (last && onlyPlaybackChanged(last, state) && before.folders === folders.length && before.files === files.length) return;
  await write('library', { state, folders, files });
  last = state;
  note({ savedAt: state.savedAt ?? 0, folders: folders.length, files: files.length });
}

const wordsAbout = (drafts: KeptDraft[]) =>
  drafts.map(({ videoId, pages }) => [videoId, ...pages.map((page) => `${page.updatedAt} ${page.actions.length}`)].join()).join('|');
let lastDrafts = '';
/** The lectures of the library. Nobody needs the notebook of a lecture that was removed. */
let lectures: Set<string> | null = null;
async function keepDrafts(): Promise<void> {
  const drafts = unsavedDrafts().filter(({ videoId }) => !lectures || lectures.has(videoId));
  const words = wordsAbout(drafts);
  if (words === lastDrafts) return;
  if (drafts.length > 0) await write('drafts', drafts);
  else await ask('keepNothing', { name: 'drafts' });
  lastDrafts = words;
  note({ drafts: drafts.length });
}

let working = Promise.resolve();
/** One after the other. If the phone has no room at all, the old copy stays. */
const then = (work: () => Promise<void>) => {
  working = working.then(work).catch(() => {});
};

/** The student leaves the app: the safe gets everything new. */
export function keepSafe(state: PersistedState): void {
  lectures = new Set(state.playlists.flatMap(({ videos }) => videos.map(({ id }) => id)));
  then(() => keepLibrary(state));
  then(keepDrafts);
}

/** The student has deleted everything himself. Then the second copy goes too. */
export function emptySafe(): void {
  waitingDrafts.clear();
  lectures = new Set();
  then(async () => {
    last = null;
    localStorage.removeItem(NOTE);
    await ask('keepNothing', { name: 'library' });
  });
  then(keepDrafts);
}

/* ---------- Opening it ---------- */

let timer = 0;
/** At the start: puts everything back that is missing. Mostly nothing is, and then the safe stays closed. */
export async function mended(loaded: LoadResult): Promise<LoadResult> {
  const known = readNote();
  if (known.drafts > 0 && !timer) {
    const drafts = (await read('drafts').catch(() => null)) ?? [];
    for (const draft of drafts) waitingDrafts.set(draft.videoId, draft);
    lastDrafts = wordsAbout(drafts);
  }
  // Who writes for an hour without leaving the app does not lose it when his battery is empty
  timer ||= window.setInterval(() => then(keepDrafts), 60_000);

  if (loaded.status !== 'ok' && loaded.status !== 'empty') return loaded;
  try {
    const savedAt = loaded.status === 'ok' ? (loaded.state.savedAt ?? 0) : -1;
    const [folders, files] = await Promise.all([FOLDERS, FILES].map(async (place) => answer((await look(place)).count())));
    if (savedAt >= known.savedAt && folders >= known.folders && files >= known.files) return loaded;
    const library = await read('library');
    if (!library) return loaded;
    await Promise.all([putBack(FOLDERS, library.folders), putBack(FILES, library.files)]);
    return savedAt >= (library.state.savedAt ?? 0) ? loaded : { status: 'ok', state: library.state, meta: loaded.meta, live: null };
  } catch {
    return loaded;
  }
}
