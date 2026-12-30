/*
 * The first script. It either starts the app at once, or waits on the front page until somebody opens the app.
 * index.html has decided that already, before anything was drawn.
 */
declare global {
  interface Window {
    /** The files of the app, written by the build. */
    appFiles?: string[];
  }
}

const page = document.documentElement;
const welcome = document.getElementById('welcome');

async function startApp(): Promise<void> {
  await import('./main');
  welcome?.remove();
  page.className = 'is-app';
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
    // No internet right now
    isOpening = false;
    button.classList.remove('is-opening');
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
