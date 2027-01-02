import { readRoute } from '../app/routes';
import { ask, onPhone, tell } from './bridge';
import { paintBars } from './colours';
import { chooseFolderOnPhone, chooseVideosOnPhone } from './files';
import { levels } from './levels';
import { onDownload, share } from './saving';

/** What Android tells when the app opens. */
interface PhoneStart {
  version: string;
  volumeSteps: number;
  /** A link that another app has sent here. */
  shared: string | null;
}

/** What the student wants when he leaves the app or switches the screen off. */
export interface Wishes {
  window: boolean;
  sound: boolean;
}
const WISHES = 'svpp-phone';
export function readWishes(): Wishes {
  try {
    return { window: true, sound: false, ...(JSON.parse(localStorage.getItem(WISHES) ?? '{}') as Partial<Wishes>) };
  } catch {
    return { window: true, sound: false };
  }
}
export function saveWishes(wishes: Wishes): void {
  try {
    localStorage.setItem(WISHES, JSON.stringify(wishes));
  } catch {
    // Then it counts until the app is closed
  }
  tell('wish', wishes);
}

/** Some screens close something with Back that Escape leaves alone, for example the notebook. */
export const BACK = 'phone:back';

/** The Back button closes what is open, then goes to the screen before, and leaves the app from the first screen. */
function back(): void {
  const target = document.activeElement ?? document.body;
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
function receive(text: string): void {
  const room = text.match(/#(join|invite)=[\w-]+/)?.[0];
  if (room) window.location.hash = room;
  else shared = text.match(/https?:\/\/\S+/)?.[0] ?? null;
  if (shared) window.dispatchEvent(new Event(SHARED));
}

export let version = '';

/** Before the app is drawn: from here on, a phone can do what the app expects from a browser. */
export function startOnPhone(): void {
  Object.assign(window, { showDirectoryPicker: chooseFolderOnPhone, showOpenFilePicker: chooseVideosOnPhone });
  Object.defineProperty(navigator, 'share', { value: share, configurable: true });
  Object.defineProperty(navigator, 'canShare', { value: () => true, configurable: true });
  document.addEventListener('click', onDownload, true);

  void import('../styles/phone.css');
  const page = document.documentElement;
  onPhone('back', back);
  onPhone<string>('shared', receive);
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
          version = phone.version;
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
