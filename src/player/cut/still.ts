import { getPlayableFile } from '../../lib/mediaVault';
import { forWorker } from '../../phone/files';
import { createWorker } from '../adaptive/createWorker';
import { LOOK_H, LOOK_W } from './frame';

const BLOCK = 10;
const COLS = LOOK_W / BLOCK;
const ROWS = LOOK_H / BLOCK;
/** On a short lecture, writing could stay from the start to the end. */
const LONG_SEC = 480;
const WAIT_MS = 2500;

function isSame(a: Uint8Array, b: Uint8Array, block: number): boolean {
  const left = (block % COLS) * BLOCK;
  const top = Math.floor(block / COLS) * BLOCK;
  let sum = 0;
  let far = 0;
  for (let y = top; y < top + BLOCK; y++)
    for (let x = left; x < left + BLOCK; x++) {
      const difference = Math.abs(a[y * LOOK_W + x] - b[y * LOOK_W + x]);
      sum += difference;
      if (difference > 26) far += 1;
    }
  return sum <= BLOCK * BLOCK * 5 && far <= 2;
}

/** Is there anything on it, or only the empty board? */
function isPlain(look: Uint8Array, block: number): boolean {
  const left = (block % COLS) * BLOCK;
  const top = Math.floor(block / COLS) * BLOCK;
  let low = 255;
  let high = 0;
  for (let y = top; y < top + BLOCK; y++)
    for (let x = left; x < left + BLOCK; x++) {
      low = Math.min(low, look[y * LOOK_W + x]);
      high = Math.max(high, look[y * LOOK_W + x]);
    }
  return high - low < 24;
}

/**
 * Marks what looks the same now, at the start of a lecture and near its end: a title bar, a logo, a watermark.
 * What the teacher writes is not there yet at the start, or not any more at the end. One of the looks may be different,
 * because some lectures begin or end with something else.
 */
export function stillBlocks(now: Uint8Array, looks: Uint8Array[]): Uint8Array {
  const still = new Uint8Array(COLS * ROWS);
  for (let block = 0; block < still.length; block++) if (looks.filter((look) => isSame(now, look, block)).length >= 3) still[block] = 1;
  // Single blocks inside a title bar can differ a little, because the video is compressed
  const whole = still.slice();
  for (let block = 0; block < still.length; block++) {
    if (still[block]) continue;
    const col = block % COLS;
    const beside = [col > 0 ? block - 1 : -1, col < COLS - 1 ? block + 1 : -1, block - COLS, block + COLS];
    if (beside.filter((next) => still[next] === 1 && !isPlain(now, next)).length >= 3) whole[block] = 1;
  }
  return whole;
}

const known = new Map<string, Promise<Uint8Array[] | null>>();

/** Pictures from the start and from the end of a lecture file. Null when it is short, or when it cannot be read. */
export function looksAround(videoId: string, duration: number): Promise<Uint8Array[] | null> {
  if (duration < LONG_SEC) return Promise.resolve(null);
  let looks = known.get(videoId);
  if (!looks) {
    looks = read(videoId, duration).catch(() => null);
    known.set(videoId, looks);
    // Next time it may work, for example when the drive is back
    void looks.then((result) => !result && known.delete(videoId));
  }
  return looks;
}

async function read(videoId: string, duration: number): Promise<Uint8Array[] | null> {
  const file = await getPlayableFile(videoId);
  if (!file) return null;
  const worker = createWorker();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(new Error('too slow')), WAIT_MS);
      worker.onerror = () => reject(new Error('no worker'));
      worker.onmessage = ({ data }) => {
        if (data.type !== 'glances') return;
        resolve(data.looks.filter((look) => look !== null));
      };
      worker.postMessage({ type: 'glance', file: forWorker(file), times: [30, 90, duration * 0.85, duration * 0.95] });
    });
  } finally {
    clearTimeout(timer);
    worker.terminate();
  }
}
