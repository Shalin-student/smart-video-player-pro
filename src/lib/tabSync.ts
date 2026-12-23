import { LOCAL_EPOCH_KEY } from './storage';

const CHANNEL_NAME = 'smart-video-player-pro:tabs';

interface TabMessage {
  type: 'ping' | 'pong' | 'release' | 'released';
  senderId: string;
  replyTo?: string;
}

const TAB_ID = `tab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

let sharedChannel: BroadcastChannel | null = null;
let isActiveTab: () => boolean = () => false;
let release: (() => Promise<void>) | null = null;

const ACTIVE_TAB_KEY = 'smart-video-player-pro:active-tab';

/** Only one tab may save. The newest claim wins. */
export function claimThisTab(): void {
  try {
    localStorage.setItem(ACTIVE_TAB_KEY, TAB_ID);
  } catch {
    // ignore storage restrictions
  }
}

export function ownsLibrary(): boolean {
  try {
    const owner = localStorage.getItem(ACTIVE_TAB_KEY);
    return owner === null || owner === TAB_ID;
  } catch {
    return true;
  }
}

/** `active`: this tab may save. `onRelease`: save everything, then stop, because another tab takes over. */
export function registerTab(active: () => boolean, onRelease: () => Promise<void>): () => void {
  isActiveTab = active;
  release = onRelease;
  return () => {
    isActiveTab = () => false;
    release = null;
  };
}

/** Calls back when another tab became the active one. */
export function onTakenOver(callback: () => void): () => void {
  const onStorage = (e: StorageEvent) => {
    if (e.key === ACTIVE_TAB_KEY && e.newValue && e.newValue !== TAB_ID) callback();
  };
  window.addEventListener('storage', onStorage);
  return () => window.removeEventListener('storage', onStorage);
}

/** Asks the active tab to save and stop. Waits for its answer, but never longer than `timeoutMs`. */
export function askOtherTabToRelease(timeoutMs = 4000): Promise<void> {
  const ch = ensureChannel();
  if (!ch) return Promise.resolve();
  return new Promise((resolve) => {
    const finish = () => {
      window.clearTimeout(timer);
      ch.removeEventListener('message', onMessage);
      resolve();
    };
    const onMessage = (event: MessageEvent<TabMessage>) => {
      if (event.data?.type === 'released' && event.data.replyTo === TAB_ID) finish();
    };
    const timer = window.setTimeout(finish, timeoutMs);
    ch.addEventListener('message', onMessage);
    ch.postMessage({ type: 'release', senderId: TAB_ID } satisfies TabMessage);
  });
}

function ensureChannel(): BroadcastChannel | null {
  if (typeof BroadcastChannel === 'undefined') return null;
  if (sharedChannel) return sharedChannel;
  try {
    const ch = new BroadcastChannel(CHANNEL_NAME);
    ch.addEventListener('message', (event: MessageEvent<TabMessage>) => {
      const msg = event.data;
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'release' && msg.senderId !== TAB_ID && release && isActiveTab()) {
        const answer = () =>
          ch.postMessage({ type: 'released', senderId: TAB_ID, replyTo: msg.senderId } satisfies TabMessage);
        release().then(answer, answer);
      }
      // A waiting or stopped tab cannot save, so it does not count as open.
      if (msg.type === 'ping' && msg.senderId !== TAB_ID && isActiveTab()) {
        try {
          ch.postMessage({ type: 'pong', senderId: TAB_ID, replyTo: msg.senderId } satisfies TabMessage);
        } catch {
          // ignore if channel closed
        }
      }
    });
    sharedChannel = ch;
    return ch;
  } catch {
    return null;
  }
}

export function startTabPresence(): void {
  ensureChannel();
}

export function isAnotherTabOpen(timeoutMs = 400): Promise<boolean> {
  const ch = ensureChannel();
  if (!ch) return Promise.resolve(false);

  return new Promise<boolean>((resolve) => {
    let settled = false;
    const finish = (result: boolean) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      ch.removeEventListener('message', onMessage);
      resolve(result);
    };

    const onMessage = (event: MessageEvent<TabMessage>) => {
      const msg = event.data;
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'pong' && msg.senderId !== TAB_ID && (!msg.replyTo || msg.replyTo === TAB_ID)) {
        finish(true);
      }
    };

    const timer = window.setTimeout(() => finish(false), timeoutMs);
    ch.addEventListener('message', onMessage);

    try {
      ch.postMessage({ type: 'ping', senderId: TAB_ID } satisfies TabMessage);
    } catch {
      finish(false);
    }
  });
}

export function onReplacedElsewhere(
  getSessionEpoch: () => number,
  callback: (newEpoch: number) => void
): () => void {
  if (typeof window === 'undefined') return () => {};

  const onStorage = (e: StorageEvent) => {
    if (e.key !== LOCAL_EPOCH_KEY) return;
    const nextEpoch = Number(e.newValue) || 0;
    if (nextEpoch > getSessionEpoch()) {
      callback(nextEpoch);
    }
  };

  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener('storage', onStorage);
  };
}
