import { useEffect, useState } from 'react';
import { isApp } from '../phone/bridge';

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms?: string[];
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform?: string }>;
}

export type PwaInstallOutcome = 'accepted' | 'dismissed' | 'unavailable';

export interface PwaInstallSnapshot {
  /** True when the browser has provided a 1-click native install prompt */
  canPrompt: boolean;
  /** True when running inside the installed standalone desktop app or just installed */
  isInstalled: boolean;
}

type Listener = (snapshot: PwaInstallSnapshot) => void;

let deferredPrompt: BeforeInstallPromptEvent | null = null;
let installedFlag = false;
let initialized = false;
const listeners = new Set<Listener>();

export function detectStandaloneMode(win: Window | undefined = typeof window !== 'undefined' ? window : undefined): boolean {
  if (isApp) return true;
  if (!win) return false;
  try {
    if (typeof win.matchMedia === 'function') {
      if (win.matchMedia('(display-mode: standalone)').matches) return true;
      if (win.matchMedia('(display-mode: window-controls-overlay)').matches) return true;
    }
    const nav = win.navigator as Navigator & { standalone?: boolean };
    if (nav && nav.standalone === true) return true;
  } catch {
    // ignore environments without matchMedia
  }
  return false;
}

export function getPwaInstallSnapshot(): PwaInstallSnapshot {
  return {
    canPrompt: deferredPrompt !== null && !installedFlag,
    isInstalled: installedFlag || detectStandaloneMode(),
  };
}

function emit(): void {
  const snap = getPwaInstallSnapshot();
  listeners.forEach((fn) => {
    try {
      fn(snap);
    } catch {
      // ignore subscriber errors
    }
  });
}

function handleBeforeInstallPrompt(e: Event): void {
  e.preventDefault();
  deferredPrompt = e as BeforeInstallPromptEvent;
  emit();
}

function handleAppInstalled(): void {
  deferredPrompt = null;
  installedFlag = true;
  emit();
}

function handleDisplayModeChange(): void {
  if (detectStandaloneMode()) {
    installedFlag = true;
    deferredPrompt = null;
  }
  emit();
}

/**
 * Attaches global PWA install listeners once at app startup (before React mounts)
 * so early `beforeinstallprompt` events from Chrome/Edge are never missed.
 */
export function initPwaInstallListener(): void {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;
  installedFlag = detectStandaloneMode();

  window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
  window.addEventListener('appinstalled', handleAppInstalled);

  try {
    if (typeof window.matchMedia === 'function') {
      const mq = window.matchMedia('(display-mode: standalone)');
      if (typeof mq.addEventListener === 'function') {
        mq.addEventListener('change', handleDisplayModeChange);
      }
    }
  } catch {
    // ignore
  }
}

export function subscribePwaInstall(listener: Listener): () => void {
  initPwaInstallListener();
  listeners.add(listener);
  listener(getPwaInstallSnapshot());
  return () => {
    listeners.delete(listener);
  };
}

export async function triggerPwaInstall(): Promise<PwaInstallOutcome> {
  if (!deferredPrompt) return 'unavailable';
  const promptEvent = deferredPrompt;
  deferredPrompt = null;
  emit();

  try {
    await promptEvent.prompt();
    const choice = await promptEvent.userChoice;
    if (choice?.outcome === 'accepted') {
      installedFlag = true;
      emit();
      return 'accepted';
    }
    emit();
    return 'dismissed';
  } catch {
    emit();
    return 'unavailable';
  }
}

export function usePwaInstall(): PwaInstallSnapshot & {
  triggerInstall: () => Promise<PwaInstallOutcome>;
} {
  const [snap, setSnap] = useState<PwaInstallSnapshot>(() => getPwaInstallSnapshot());

  useEffect(() => {
    return subscribePwaInstall(setSnap);
  }, []);

  return {
    ...snap,
    triggerInstall: triggerPwaInstall,
  };
}

/** Test-only reset helper */
export function __resetPwaInstallForTests(): void {
  if (typeof window !== 'undefined' && initialized) {
    window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.removeEventListener('appinstalled', handleAppInstalled);
  }
  deferredPrompt = null;
  installedFlag = false;
  initialized = false;
  listeners.clear();
}
