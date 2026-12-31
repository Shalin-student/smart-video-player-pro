/*
 * The first script. It either starts the app at once, or waits on the front page until somebody opens the app.
 * index.html has decided that already, before anything was drawn.
 */
import { fetchAgain } from './lib/fetchAgain';

declare global {
  interface Window {
    /** The files of the app, written by the build. */
    appFiles?: string[];
  }
}

const page = document.documentElement;
const welcome = document.getElementById('welcome');
const FILES = window.appFiles ?? [];

const TRIES = 'svpp:tries';
/** On a weak connection, a file of the app can get lost on its way. A module that failed once stays lost until the page is loaded again. */
function tryAgain(): void {
  let tries = 9;
  try {
    tries = Number(sessionStorage.getItem(TRIES) ?? 0);
    sessionStorage.setItem(TRIES, String(tries + 1));
  } catch {
    // Without a memory it could go on for ever: ask at once
  }
  if (tries < 3 && navigator.onLine) {
    window.setTimeout(() => void fetchAgain(FILES).then(() => window.location.reload()), 400 * 3 ** tries);
    return;
  }
  const box = document.createElement('main');
  box.id = 'no-app';
  box.innerHTML = `<h1>The app did not arrive.</h1><p>Your internet seems to be weak right now. Your playlists and notes are safe: they are on this device.</p><button type="button">Try again</button>`;
  document.getElementById('root')!.replaceChildren(box);
  const button = box.querySelector('button')!;
  const reload = async () => {
    button.disabled = true;
    button.textContent = 'One moment…';
    try {
      sessionStorage.removeItem(TRIES);
    } catch {
      // see above
    }
    await fetchAgain(FILES);
    window.location.reload();
  };
  button.addEventListener('click', reload);
  window.addEventListener('online', reload);
}

async function startApp(): Promise<void> {
  try {
    await import('./main');
  } catch {
    tryAgain();
    return;
  }
  welcome?.remove();
  page.className = 'is-app';
  try {
    sessionStorage.removeItem(TRIES);
  } catch {
    // It was not there
  }
}

/** The app is on the screen, or it takes so long that nobody should wait for it. */
const drawn = () =>
  new Promise<void>((done) => {
    const root = document.getElementById('root')!;
    const look = () => root.childElementCount > 0 && (watcher.disconnect(), done());
    const watcher = new MutationObserver(look);
    watcher.observe(root, { childList: true });
    look();
    window.setTimeout(done, 1500);
  });

let isOpening = false;
async function open(button: HTMLElement): Promise<void> {
  if (isOpening) return;
  isOpening = true;
  button.classList.add('is-opening');
  try {
    localStorage.setItem('svpp-opened', '1');
  } catch {
    // The front page comes again next time
  }
  try {
    await import('./main');
  } catch {
    isOpening = false;
    button.classList.remove('is-opening');
    // With internet it is only a lost file. Without it, the front page stays
    if (navigator.onLine) {
      window.history.replaceState(null, '', `${window.location.pathname}#home`);
      await fetchAgain(FILES);
      window.location.reload();
    }
    return;
  }
  const swap = async () => {
    window.history.replaceState(null, '', `${window.location.pathname}#home`);
    welcome?.remove();
    page.className = 'is-app';
    window.scrollTo(0, 0);
    await drawn();
  };
  if ('startViewTransition' in document) document.startViewTransition(swap);
  else await swap();
}

/** Asks for the files of the app before somebody clicks, so that it opens at once. */
function fetchApp(how: 'prefetch' | 'modulepreload'): void {
  for (const file of window.appFiles ?? []) {
    const isStyle = file.endsWith('.css');
    const link = document.createElement('link');
    link.rel = isStyle && how === 'modulepreload' ? 'preload' : how;
    link.as = isStyle ? 'style' : 'script';
    link.crossOrigin = '';
    link.href = file;
    document.head.append(link);
  }
  window.appFiles = [];
}

if (page.classList.contains('is-page') && welcome) {
  const buttonAt = (event: Event) => (event.target as Element).closest<HTMLElement>('[data-open]');
  welcome.addEventListener('click', (event) => {
    const button = buttonAt(event);
    if (!button || (event as MouseEvent).ctrlKey || (event as MouseEvent).metaKey) return;
    event.preventDefault();
    void open(button);
  });
  for (const name of ['pointerover', 'touchstart', 'focusin'])
    welcome.addEventListener(name, (event) => buttonAt(event) && fetchApp('modulepreload'), { passive: true });
  const isSaving = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
  const later = window.requestIdleCallback ?? ((run: () => void) => window.setTimeout(run, 300));
  const settle = () =>
    later(() => {
      void import('../site/client').then((client) => client.play(welcome)).catch(() => {});
      if (!isSaving) window.setTimeout(() => later(() => fetchApp('prefetch')), 2500);
    });
  if (document.readyState === 'complete') settle();
  else window.addEventListener('load', settle);
} else void startApp();
