import { SpeedSpan } from './speedMap';

export type ScanRequest = { type: 'scan'; file: Blob; from: number; duration: number } | { type: 'stop' } | { type: 'clock'; on: boolean };

export type ScanReply =
  | { type: 'tick' }
  | { type: 'plan'; spans: SpeedSpan[]; done: false; progress: number }
  /** The whole lecture is read. `peaks` is its loudness from start to end, for the seek bar. */
  | { type: 'plan'; spans: SpeedSpan[]; done: true; progress: 1; peaks: number[] }
  | { type: 'failed'; reason: 'silent' | 'codec' | 'file'; detail?: string };
