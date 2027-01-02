import { readRoute } from '../app/routes';
import { ask, onPhone, tell } from './bridge';
import { paintBars } from './colours';
import { chooseFolderOnPhone, chooseVideosOnPhone, PhoneEntry } from './files';
import { levels } from './levels';
import { onDownload, share } from './saving';

/** What Android tells when the app opens. */
interface PhoneStart {
  version: string;
  /** Counts up with every version. */
  code: number;
  /** It was installed by the Play Store, which also brings the next versions. */
  fromStore: boolean;
  volumeSteps: number;
  /** A link that another app has sent here. */
  shared: string | null;
}

/** What the student wants while the app is not in front. */
export interface Wishes {
  /** A small window when he leaves the app */
  window: boolean;
  /** The sound goes on with the screen off */
  sound: boolean;
  /** A reminder every day at this time, for example 19:30. Empty: none. */
  remind: string;
}
const WISHES = 'svpp-phone';
/** The student has changed his mind about something that Android has to know (see App.tsx). */
export const WISHED = 'phone:wished';
const USUAL: Wishes = { window: true, sound: false, remind: '' };
export function readWishes(): Wishes {
  try {
    return { ...USUAL, ...(JSON.parse(localStorage.getItem(WISHES) ?? '{}') as Partial<Wishes>) };
  } catch {
    return USUAL;
  }
}
export function saveWishes(change: Partial<Wishes>): Wishes {
  const wishes = { ...readWishes(), ...change };
  try {
    localStorage.setItem(WISHES, JSON.stringify(wishes));
  } catch {
    // Then it counts until the app is closed
  }
  tell('wish', wishes);
  window.dispatchEvent(new Event(WISHED));
  return wishes;
}

/** Some screens close something with Back that Escape leaves alone, for example the notebook. */
export const BACK = 'phone:back';

/** The Back button closes what is open, then goes to the screen before, and leaves the app from the first screen. */
function back(): void {
  const focused = document.activeElement;
  const isFocused = focused && focused !== document.body;
  // A window only hears keys that are pressed inside of it
  const target = isFocused ? focused : ([...document.querySelectorAll('[aria-modal="true"]')].pop() ?? document.body);
  // Whoever closes something says so with preventDefault()
  const escape = new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true });
  if (!target.dispatchEvent(escape)) return;
  if (!window.dispatchEvent(new Event(BACK, { cancelable: true }))) return;
  const { navigation } = window as { navigation?: { canGoBack: boolean } };
  if (readRoute().view === 'home') tell('leave');
  else if (navigation?.canGoBack) window.history.back();
  else window.location.hash = '#home';
}

/** Another app has shared a link, for example YouTube, or a friend has sent the link of his room. */
export const SHARED = 'phone:shared';
let shared: string | null = null;
/** The link, once. */
export function takeShared(): string | null {
  const link = shared;
  shared = null;
  return link;
}

/** A file manager or a chat has opened videos with this app. */
export const OPENED = 'phone:opened';
let opened: PhoneEntry[] = [];
/** These videos, once. */
export function takeOpened(): PhoneEntry[] {
  const files = opened;
  opened = [];
  return files;
}
function receive(text: string): void {
  const room = text.match(/#(join|invite)=[\w-]+/)?.[0];
  if (room) window.location.hash = room;
  else shared = text.match(/https?:\/\/\S+/)?.[0] ?? null;
  if (shared) window.dispatchEvent(new Event(SHARED));
}

let onStarted: (phone: PhoneStart) => void;
/** Android has answered for the first time. */
export const phoneStarted = new Promise<PhoneStart>((done) => (onStarted = done));

/** Before the app is drawn: from here on, a phone can do what the app expects from a browser. */
export function startOnPhone(): void {
  Object.assign(window, { showDirectoryPicker: chooseFolderOnPhone, showOpenFilePicker: chooseVideosOnPhone });
  Object.defineProperty(navigator, 'share', { value: share, configurable: true });
  Object.defineProperty(navigator, 'canShare', { value: () => true, configurable: true });
  // On an older phone, a page may not copy anything by itself
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: (text: string) => ask('copy', { text }) }, configurable: true });
  document.addEventListener('click', onDownload, true);

  void import('../styles/phone.css');
  const page = document.documentElement;
  onPhone('back', back);
  onPhone<string>('shared', receive);
  onPhone<PhoneEntry[]>('opened', (files) => {
    opened = files;
    window.dispatchEvent(new Event(OPENED));
  });
  onPhone<string>('go', (place) => (window.location.hash = place));
  // From now on, Android may close the app at any time. This saves everything
  onPhone('hidden', () => window.dispatchEvent(new Event('beforeunload')));
  onPhone<boolean>('small', (on) => page.classList.toggle('is-small', on));
  onPhone<Record<string, number>>('edges', (edges) => {
    for (const [side, room] of Object.entries(edges)) page.style.setProperty(`--safe-${side}`, `${room}px`);
  });

  const root = document.getElementById('root')!;
  const look = () => {
    if (root.childElementCount === 0) return;
    drawn.disconnect();
    // Two frames later, the first picture is really on the screen, and the logo can go
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        paintBars();
        void ask<PhoneStart>('start', readWishes()).then((phone) => {
          onStarted(phone);
          levels.steps = phone.volumeSteps;
          if (phone.shared) receive(phone.shared);
        });
      })
    );
  };
  const drawn = new MutationObserver(look);
  drawn.observe(root, { childList: true });
  look();
}
