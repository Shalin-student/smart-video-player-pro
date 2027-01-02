/*
 * The Android app is this web app with a small Android part around it (see android/). They talk in short messages.
 * The website is built without all of this: there, `isApp` is false, and the build drops what stands behind it.
 */
export const isApp = import.meta.env.MODE === 'android';
/** For sentences like “stored only in this browser”. */
export const HERE = isApp ? 'app' : 'browser';

interface PhonePort {
  postMessage: (message: string) => void;
  onmessage: ((event: { data: string }) => void) | null;
}

declare global {
  interface Window {
    /** Made by Android (Bridge.kt), for this page only. A page inside of it, like the player of YouTube, does not get it. */
    phonePort?: PhonePort;
  }
}

type Message = { id: number; value?: unknown; error?: string } | { event: string; data: unknown };

const waiting = new Map<number, { done: (value: unknown) => void; fail: (error: Error) => void }>();
const listeners = new Map<string, Set<(data: never) => void>>();
let last = 0;

function receive({ data }: { data: string }): void {
  const message = JSON.parse(data) as Message;
  if ('event' in message) {
    listeners.get(message.event)?.forEach((run) => run(message.data as never));
    return;
  }
  const question = waiting.get(message.id);
  waiting.delete(message.id);
  if (message.error === undefined) question?.done(message.value);
  else question?.fail(new Error(message.error));
}

/** Tells Android something. Nobody waits for an answer. */
export function tell(what: string, details: object = {}): void {
  if (!isApp || !window.phonePort) return;
  const port = window.phonePort;
  port.onmessage ??= receive;
  port.postMessage(JSON.stringify({ what, ...details }));
}

/** Asks Android for something, for example for the videos of this phone. */
export function ask<T = void>(what: string, details: object = {}): Promise<T> {
  if (!isApp || !window.phonePort) return Promise.reject(new Error('This is not the Android app.'));
  return new Promise<T>((done, fail) => {
    const id = ++last;
    waiting.set(id, { done: done as (value: unknown) => void, fail });
    tell(what, { id, ...details });
  });
}

/** Listens to Android, for example for the Back button. Returns a function that ends it. */
export function onPhone<T = void>(event: string, run: (data: T) => void): () => void {
  const all = listeners.get(event) ?? new Set();
  listeners.set(event, all.add(run as (data: never) => void));
  return () => all.delete(run as (data: never) => void);
}
