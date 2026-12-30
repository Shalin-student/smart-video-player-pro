import { SpeedSpan } from './speedMap';

export type ScanRequest = { type: 'scan'; file: Blob; from: number; duration: number } | { type: 'stop' } | { type: 'clock'; on: boolean };

export type ScanReply =
  | { type: 'tick' }
  | { type: 'plan'; spans: SpeedSpan[]; done: boolean; progress: number }
  | { type: 'failed'; reason: 'silent' | 'codec' | 'file'; detail?: string };
