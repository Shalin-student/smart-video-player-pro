import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import manifestRaw from '../../public/manifest.webmanifest?raw';
import {
  __resetPwaInstallForTests,
  BeforeInstallPromptEvent,
  getPwaInstallSnapshot,
  initPwaInstallListener,
  subscribePwaInstall,
  triggerPwaInstall,
} from '../lib/pwaInstall';

describe('Desktop PWA Install & Manifest Integrity', () => {
  afterEach(() => {
    __resetPwaInstallForTests();
  });

  it('manifest.webmanifest uses subpath-safe relative URLs and valid 192/512 PNG icons', () => {
    const manifest = JSON.parse(manifestRaw) as {
      id?: string;
      start_url?: string;
      scope?: string;
      display?: string;
      icons?: Array<{ src: string; sizes: string; type: string; purpose?: string }>;
    };

    expect(manifest.id).toBe('./');
    expect(manifest.start_url).toBe('./');
    expect(manifest.scope).toBe('./');
    expect(manifest.display).toBe('standalone');

    const icons = manifest.icons ?? [];
    const has192Png = icons.some((i) => i.sizes === '192x192' && i.type === 'image/png' && i.src === './icon-192.png');
    const has512Png = icons.some((i) => i.sizes === '512x512' && i.type === 'image/png' && i.src === './icon-512.png');
    const hasMaskable = icons.some(
      (i) => i.purpose === 'maskable' && i.type === 'image/png' && i.src === './icon-maskable-512.png'
    );
    expect(has192Png).toBe(true);
    expect(has512Png).toBe(true);
    expect(hasMaskable).toBe(true);
    // The build puts everything from public/ into the list of the service worker (see vite.config.ts)
    for (const { src } of icons) expect([src, existsSync(join(__dirname, '../../public', src))]).toEqual([src, true]);
  });

  it('captures beforeinstallprompt early and resolves accepted install cleanly', async () => {
    const fakeWindow = new EventTarget() as unknown as Window;
    const origWindow = globalThis.window;
    (globalThis as unknown as { window: Window }).window = fakeWindow;

    try {
      initPwaInstallListener();
      expect(getPwaInstallSnapshot().canPrompt).toBe(false);

      const snapshots: Array<{ canPrompt: boolean; isInstalled: boolean }> = [];
      const unsub = subscribePwaInstall((s) => snapshots.push(s));

      const promptSpy = vi.fn().mockResolvedValue(undefined);
      const evt = new Event('beforeinstallprompt', { cancelable: true }) as BeforeInstallPromptEvent;
      Object.defineProperty(evt, 'prompt', { value: promptSpy });
      Object.defineProperty(evt, 'userChoice', {
        value: Promise.resolve({ outcome: 'accepted' as const }),
      });

      fakeWindow.dispatchEvent(evt);
      expect(evt.defaultPrevented).toBe(true);
      expect(getPwaInstallSnapshot().canPrompt).toBe(true);

      const outcome = await triggerPwaInstall();
      expect(promptSpy).toHaveBeenCalledTimes(1);
      expect(outcome).toBe('accepted');
      expect(getPwaInstallSnapshot().isInstalled).toBe(true);
      expect(getPwaInstallSnapshot().canPrompt).toBe(false);
      expect(snapshots.length).toBeGreaterThanOrEqual(3);

      unsub();
    } finally {
      __resetPwaInstallForTests();
      (globalThis as unknown as { window: Window }).window = origWindow;
    }
  });

  it('returns unavailable when no native prompt is buffered and updates on appinstalled', async () => {
    const fakeWindow = new EventTarget() as unknown as Window;
    const origWindow = globalThis.window;
    (globalThis as unknown as { window: Window }).window = fakeWindow;

    try {
      initPwaInstallListener();
      expect(await triggerPwaInstall()).toBe('unavailable');

      fakeWindow.dispatchEvent(new Event('appinstalled'));
      expect(getPwaInstallSnapshot().isInstalled).toBe(true);
    } finally {
      __resetPwaInstallForTests();
      (globalThis as unknown as { window: Window }).window = origWindow;
    }
  });
});
