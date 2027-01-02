import { ask, isApp } from './bridge';

/** One file, as Android describes it. */
export interface PhoneEntry {
  /** The address that Android knows, for example content://media/external/video/media/42 */
  uri: string;
  name: string;
  /** Its place inside of the chosen folder, for example `01 Ratio/02 Basics.mp4` */
  path: string;
  size: number;
  modified: number;
  type: string;
  /** Android knows the length of most videos. */
  seconds?: number;
}

type Permission = 'granted' | 'denied' | 'prompt';

const FILES = '/~file/';
/** Is this the address of a file on the phone? It is only good until the app is closed, like a `blob:` address. */
export const isPhoneAddress = (src: string) => isApp && src.startsWith(window.location.origin + FILES);

/** The address of Android in letters that are allowed in every link. */
function keyOf(uri: string): string {
  const bytes = String.fromCharCode(...new TextEncoder().encode(uri));
  return btoa(bytes).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}
const addressOf = ({ uri, name }: PhoneEntry) => `${window.location.origin}${FILES}${keyOf(uri)}/${encodeURIComponent(name)}`;

/** A small picture of a video, made by Android. */
export const pictureOf = (uri: string) => `/~picture/${keyOf(uri)}`;

/** What a worker needs to read a file of the phone. */
export interface PhoneBytes {
  url: string;
  size: number;
}

/** A file on the phone. To the app it looks like any other file, but it is read in place, and only as much of it as is needed. */
export class PhoneFile extends File {
  readonly url: string;
  constructor(readonly entry: PhoneEntry) {
    super([], entry.name, { type: entry.type, lastModified: entry.modified });
    this.url = addressOf(entry);
    Object.defineProperty(this, 'size', { value: entry.size });
  }
  private async read(): Promise<Response> {
    const answer = await fetch(this.url);
    if (!answer.ok) throw new DOMException('The file is not there any more.', 'NotFoundError');
    return answer;
  }
  override text = async () => (await this.read()).text();
  override arrayBuffer = async () => (await this.read()).arrayBuffer();
  override slice = (from = 0, to = this.size): Blob => new PhonePart(this.url, from, Math.min(to, this.size));
}

class PhonePart extends Blob {
  constructor(
    private readonly url: string,
    private readonly from: number,
    private readonly to: number
  ) {
    super();
  }
  override arrayBuffer = () => readPart(this.url, this.from, this.to).then((part) => part.buffer);
}

/** Only these bytes of a file on the phone. Also used inside of a worker. */
export async function readPart(url: string, from: number, to: number): Promise<Uint8Array<ArrayBuffer>> {
  if (to <= from) return new Uint8Array();
  const answer = await fetch(url, { headers: { Range: `bytes=${from}-${to - 1}` } });
  if (answer.status !== 206) throw new DOMException('This part of the file cannot be read.', 'NotReadableError');
  return new Uint8Array(await answer.arrayBuffer());
}

/** An address that a <video> can play. */
export const addressOfFile = (file: Blob) => (isApp && file instanceof PhoneFile ? file.url : URL.createObjectURL(file));

/** A file as it can be sent to a worker. */
export const forWorker = (file: Blob): Blob | PhoneBytes => (isApp && file instanceof PhoneFile ? { url: file.url, size: file.size } : file);

/** The length of a video, if Android knows it. */
export const knownSeconds = (file: File) => (isApp && file instanceof PhoneFile ? file.entry.seconds : undefined);

abstract class PhoneHandle {
  abstract readonly kind: 'file' | 'directory';
  constructor(
    readonly uri: string,
    readonly name: string
  ) {}
  queryPermission = () => ask<Permission>('mayRead', { uri: this.uri });
  requestPermission = () => ask<Permission>('askToRead', { uri: this.uri });
  isSameEntry = async (other: unknown) => other instanceof PhoneHandle && other.uri === this.uri;
}

/** Stands in for the FileSystemFileHandle of a browser on a computer. */
export class PhoneFileHandle extends PhoneHandle {
  readonly kind = 'file';
  /** `fresh`: Android has just told about this file, so it does not have to be asked again. */
  constructor(
    readonly entry: PhoneEntry,
    private readonly fresh = false
  ) {
    super(entry.uri, entry.name);
  }
  getFile = async () => new PhoneFile(this.fresh ? this.entry : { ...this.entry, ...(await ask<Partial<PhoneEntry>>('look', { uri: this.uri })) });
}

type Child = PhoneFileHandle | PhoneFolder;

/** Stands in for the FileSystemDirectoryHandle. Its address is a folder that the student chose, or a folder of his video library. */
export class PhoneFolder extends PhoneHandle {
  readonly kind = 'directory';
  constructor(
    uri: string,
    name: string,
    private readonly children?: Child[]
  ) {
    super(uri, name);
  }
  async *entries(): AsyncIterableIterator<[string, Child]> {
    const children = this.children ?? sortIntoFolders(await ask<PhoneEntry[]>('list', { uri: this.uri }), this.uri);
    for (const child of children) yield [child.name, child];
  }
}

/** Android gives all files of a folder at once, with their paths. The app walks through folders one by one. */
export function sortIntoFolders(entries: PhoneEntry[], uri: string): Child[] {
  const folders = new Map<string, PhoneEntry[]>();
  const children: Child[] = [];
  for (const entry of entries) {
    const slash = entry.path.indexOf('/');
    if (slash < 0) {
      children.push(new PhoneFileHandle(entry, true));
      continue;
    }
    const folder = entry.path.slice(0, slash);
    if (!folders.has(folder)) folders.set(folder, []);
    folders.get(folder)!.push({ ...entry, path: entry.path.slice(slash + 1) });
  }
  for (const [name, inside] of folders) {
    const place = `${uri}#${name}`;
    children.push(new PhoneFolder(place, name, sortIntoFolders(inside, place)));
  }
  return children;
}

/* ---------- Kept in IndexedDB: a few words about the file, never the file ---------- */

type Kept = { phone: 'file'; entry: PhoneEntry } | { phone: 'folder'; uri: string; name: string };

export function pack(handle: FileSystemHandle): FileSystemHandle | Kept {
  if (!isApp) return handle;
  const own: unknown = handle;
  if (own instanceof PhoneFileHandle) return { phone: 'file', entry: own.entry };
  if (own instanceof PhoneFolder) return { phone: 'folder', uri: own.uri, name: own.name };
  return handle;
}

export function unpack<T>(kept: T): T {
  if (!isApp || !kept || typeof kept !== 'object' || !('phone' in kept)) return kept;
  const own = kept as unknown as Kept;
  return (own.phone === 'file' ? new PhoneFileHandle(own.entry) : new PhoneFolder(own.uri, own.name)) as unknown as T;
}

/* ---------- The windows of Android for choosing ---------- */

const closed = () => new DOMException('The student closed the window.', 'AbortError');

export async function chooseFolderOnPhone(): Promise<PhoneFolder> {
  const folder = await ask<{ uri: string; name: string } | null>('chooseFolder');
  if (!folder) throw closed();
  return new PhoneFolder(folder.uri, folder.name);
}

export async function chooseVideosOnPhone(): Promise<PhoneFileHandle[]> {
  const files = await ask<PhoneEntry[] | null>('chooseVideos');
  if (!files) throw closed();
  return files.map((entry) => new PhoneFileHandle(entry, true));
}
