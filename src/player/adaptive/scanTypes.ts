import type { PhoneBytes } from '../../phone/files';
import type { SceneSpan } from './scenes';
import type { SpeedSpan } from './speedMap';

/** In the Android app, a file of the phone is an address that the worker reads from. */
export type ScanFile = Blob | PhoneBytes;

export type ScanRequest =
  /** Read the sound, first from `from` to the end, then the part before it. */
  | { type: 'scan'; file: ScanFile; from: number; duration: number }
  /** Look at the picture from `from` on, a little ahead of the student. `seen` is known already. */
  | { type: 'look'; file: ScanFile; from: number; duration: number; seen: SceneSpan[] }
  /** One picture near each of these moments, whatever the student does. */
  | { type: 'glance'; file: ScanFile; times: number[] }
  /** Has the file a sound that nobody here can decode? */
  | { type: 'sound'; file: ScanFile }
  /** Where the student is now. */
  | { type: 'at'; time: number }
  | { type: 'clock'; on: boolean };

export type ScanReply =
  | { type: 'tick' }
  | { type: 'plan'; spans: SpeedSpan[]; done: boolean; progress: number }
  | { type: 'scenes'; spans: SceneSpan[] }
  /** In the order of the moments. Null when a picture cannot be read. */
  | { type: 'glances'; looks: (Uint8Array | null)[] }
  | { type: 'sound'; isUnknown: boolean }
  | { type: 'failed'; reason: 'silent' | 'codec' | 'file'; detail?: string };
