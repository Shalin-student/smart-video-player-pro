import type { Scene, SceneSpan } from './scenes';
import type { SpeedSpan } from './speedMap';

// Finished speed plans, so a lecture is read only once. A plan is a few kilobytes of numbers:
// no sound and no video is ever stored. It lives in its own database, so older versions of the
// app never see it.
const DB_NAME = 'smart-video-player-pro-speed';
const STORE = 'plans';
/** Raise this when the planner changes, so old plans are made again. */
export const PLAN_VERSION = 1;
const MAX_PLANS = 600;

interface StoredPlan {
  version: number;
  fileSize: number;
  usedAt: number;
  /** start, end, rate, start, end, rate, ... */
  numbers: Float32Array;
  /** The same for what the teacher does. Older plans do not have it, then it is read later. */
  scenes?: Float32Array;
}

/** What is known about a lecture: its speeds by the sound, and what the teacher does in the picture. */
export interface LecturePlan {
  spans: SpeedSpan[];
  scenes: SceneSpan[];
}

/** Their places are stored, so never change the order. */
const SCENES: Scene[] = ['other', 'writing', 'facing'];

let db: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  db ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => {
      request.result.onclose = () => (db = null);
      resolve(request.result);
    };
    request.onerror = () => reject(request.error);
  }).catch((error) => {
    db = null;
    throw error;
  });
  return db;
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
  });
}

export async function loadPlan(videoId: string, fileSize: number): Promise<LecturePlan | null> {
  try {
    const store = (await open()).transaction(STORE, 'readonly').objectStore(STORE);
    const plan = await new Promise<StoredPlan | undefined>((resolve, reject) => {
      const request = store.get(videoId);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    if (!plan || plan.version !== PLAN_VERSION || plan.fileSize !== fileSize) return null;
    const spans: SpeedSpan[] = [];
    for (let i = 0; i + 2 < plan.numbers.length; i += 3) {
      spans.push({ start: plan.numbers[i], end: plan.numbers[i + 1], rate: Math.round(plan.numbers[i + 2] * 100) / 100 });
    }
    const scenes: SceneSpan[] = [];
    const seen = plan.scenes ?? new Float32Array();
    for (let i = 0; i + 2 < seen.length; i += 3) scenes.push({ start: seen[i], end: seen[i + 1], scene: SCENES[seen[i + 2]] ?? 'other' });
    return spans.length > 0 ? { spans, scenes } : null;
  } catch {
    return null;
  }
}

export async function savePlan(videoId: string, fileSize: number, plan: LecturePlan): Promise<void> {
  try {
    const numbers = new Float32Array(plan.spans.length * 3);
    plan.spans.forEach((span, i) => numbers.set([span.start, span.end, span.rate], i * 3));
    const scenes = new Float32Array(plan.scenes.length * 3);
    plan.scenes.forEach((span, i) => scenes.set([span.start, span.end, SCENES.indexOf(span.scene)], i * 3));
    const tx = (await open()).transaction(STORE, 'readwrite');
    const store = tx.objectStore(STORE);
    store.put({ version: PLAN_VERSION, fileSize, usedAt: Date.now(), numbers, scenes } satisfies StoredPlan, videoId);
    const count = store.count();
    count.onsuccess = () => {
      if (count.result <= MAX_PLANS) return;
      const old: [IDBValidKey, number][] = [];
      const cursor = store.openCursor();
      cursor.onsuccess = () => {
        const at = cursor.result;
        if (at) {
          old.push([at.key, (at.value as StoredPlan).usedAt]);
          at.continue();
          return;
        }
        old.sort((a, b) => a[1] - b[1]);
        old.slice(0, count.result - MAX_PLANS + 50).forEach(([key]) => store.delete(key));
      };
    };
    await done(tx);
  } catch {
    // The plan is only a shortcut: without it the lecture is read again
  }
}

export async function clearPlans(): Promise<void> {
  try {
    const tx = (await open()).transaction(STORE, 'readwrite');
    tx.objectStore(STORE).clear();
    await done(tx);
  } catch {
    // nothing stored
  }
}
