import { LOCAL_EPOCH_KEY } from './storage';

const CHANNEL_NAME = 'smart-video-player-pro:tabs';

interface TabMessage {
  type: 'ping' | 'pong';
  senderId: string;
  replyTo?: string;
}

const TAB_ID = `tab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

let sharedChannel: BroadcastChannel | null = null;

function ensureChannel(): BroadcastChannel | null {
  if (typeof BroadcastChannel === 'undefined') return null;
  if (sharedChannel) return sharedChannel;
  try {
    const ch = new BroadcastChannel(CHANNEL_NAME);
    ch.addEventListener('message', (event: MessageEvent<TabMessage>) => {
      const msg = event.data;
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'ping' && msg.senderId !== TAB_ID) {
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
