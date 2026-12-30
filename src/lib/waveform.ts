import { loadWaveformFromIndexedDb, saveWaveformToIndexedDb } from './idbStore';

// Decodes local/demo video audio tracks into normalized timeline waveform peaks
// with real IndexedDB persistence so scrubbing reveals spoken dialogue vs. silent pauses without re-decoding.

const PEAK_COUNT = 128;
const MAX_DECODE_BYTES = 45 * 1024 * 1024;
// Guard against multi-hour compressed lectures expanding to >2GB of raw 32-bit PCM during decodeAudioData
const MAX_DECODE_DURATION_SEC = 30 * 60;
const memoryCache = new Map<string, number[]>();

export async function extractAudioWaveformPeaks(
  cacheKey: string,
  src: string,
  options?: { peakCount?: number; durationSec?: number; signal?: AbortSignal }
): Promise<number[] | null> {
  const peakCount = options?.peakCount ?? PEAK_COUNT;
  if (!src || src.startsWith('https://www.youtube.com')) return null;
  if (options?.signal?.aborted) return null;

  const memHit = memoryCache.get(cacheKey);
  if (memHit) return memHit;

  const idbHit = await loadWaveformFromIndexedDb(cacheKey);
  if (options?.signal?.aborted) return null;
  if (idbHit && idbHit.length > 0) {
    memoryCache.set(cacheKey, idbHit);
    return idbHit;
  }
  // Long lectures get their waveform from the Smart Adaptive scan instead (see rememberWaveform)
  if (options?.durationSec && options.durationSec > MAX_DECODE_DURATION_SEC) return null;

  try {
    const resp = await fetch(src, { signal: options?.signal });
    if (!resp.ok || options?.signal?.aborted) return null;
    const contentLen = Number(resp.headers.get('content-length') || '0');
    if (contentLen > MAX_DECODE_BYTES) return null;

    const arrayBuffer = await resp.arrayBuffer();
    if (options?.signal?.aborted) return null;
    if (arrayBuffer.byteLength > MAX_DECODE_BYTES || arrayBuffer.byteLength === 0) return null;

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    const ctx = new AudioCtx();
    try {
      // Avoid unnecessary .slice(0) copy — decodeAudioData consumes arrayBuffer directly
      const audioBuffer = await ctx.decodeAudioData(arrayBuffer);
      if (options?.signal?.aborted) return null;
      const channel = audioBuffer.getChannelData(0);
      const blockSize = Math.max(1, Math.floor(channel.length / peakCount));
      const rawPeaks: number[] = [];
      let maxPeak = 0.001;

      for (let i = 0; i < peakCount; i++) {
        const start = i * blockSize;
        const end = Math.min(channel.length, start + blockSize);
        let sumSq = 0;
        const stride = Math.max(1, Math.floor((end - start) / 256));
        let samples = 0;
        for (let j = start; j < end; j += stride) {
          const v = channel[j];
          sumSq += v * v;
          samples++;
        }
        const rms = samples > 0 ? Math.sqrt(sumSq / samples) : 0;
        rawPeaks.push(rms);
        if (rms > maxPeak) maxPeak = rms;
      }

      const normalized = rawPeaks.map((v) => {
        const ratio = v / maxPeak;
        return Math.round(Math.max(0.05, Math.min(1, ratio)) * 100) / 100;
      });
      memoryCache.set(cacheKey, normalized);
      saveWaveformToIndexedDb(cacheKey, normalized).catch(() => {});
      return normalized;
    } finally {
      ctx.close().catch(() => {});
    }
  } catch {
    return null;
  }
}

/** Keeps a waveform that was already measured somewhere else, so any lecture length can have one. */
export async function rememberWaveform(cacheKey: string, peaks: number[]): Promise<void> {
  memoryCache.set(cacheKey, peaks);
  await saveWaveformToIndexedDb(cacheKey, peaks).catch(() => {});
}
