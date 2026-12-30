import type { ScanWorker } from './AdaptiveDriver';

/** Reads a lecture file apart from the page, so the video and the buttons never wait for it. */
export const createWorker = () => new Worker(new URL('./scan.worker.ts', import.meta.url), { type: 'module' }) as unknown as ScanWorker;
