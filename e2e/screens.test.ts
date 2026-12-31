import type { Page } from 'playwright-core';
import { describe, expect, it } from 'vitest';
import { openApp, wait } from './app';
import { studentLibrary } from './library';

const touch = { hasTouch: true, isMobile: true };
const SCREENS = {
  'small phone': { viewport: { width: 340, height: 640 }, ...touch },
  phone: { viewport: { width: 390, height: 844 }, ...touch },
  'phone held sideways': { viewport: { width: 844, height: 390 }, ...touch },
  tablet: { viewport: { width: 820, height: 1180 }, ...touch },
  'tablet held sideways': { viewport: { width: 1180, height: 820 }, ...touch },
  'low laptop': { viewport: { width: 1280, height: 640 } },
  computer: { viewport: { width: 1536, height: 864 } },
  'very wide': { viewport: { width: 2560, height: 1080 } },
};
const VIEWS = ['home', 'universe', 'player', 'analytics', 'planning', 'docs', 'rank', 'story'];
const RANK_TABS = ['rank', 'records', 'store', 'friends', 'cards'];

/** Everything that sticks out of the screen, except in areas that scroll by themselves. */
const outside = (page: Page) =>
  page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    const found =
      document.documentElement.scrollWidth > width ? [`the page is ${document.documentElement.scrollWidth} wide, the screen ${width}`] : [];
    const scrolls = (el: Element | null): boolean => {
      for (let up = el?.parentElement; up; up = up.parentElement) if (/auto|scroll|hidden|clip/.test(getComputedStyle(up).overflowX)) return true;
      return false;
    };
    for (const el of document.querySelectorAll('body *')) {
      const box = el.getBoundingClientRect();
      if (box.width > 0 && box.right > width + 1.5 && !scrolls(el)) found.push(`${el.tagName}.${el.getAttribute('class')}: ${Math.round(box.right)}`);
    }
    return found.slice(0, 5);
  });

/** Every button must be large enough for a finger. The bars of a chart are as wide as there is room. */
const tooSmall = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('button, select, [role="tab"]')]
      .map((el) => ({ el, box: el.getBoundingClientRect() }))
      .filter(
        ({ el, box }) =>
          box.width > 0 &&
          !el.closest('.chart-bars') &&
          el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) &&
          Math.min(box.width, box.height) < 24
      )
      .map(({ el, box }) => `${el.getAttribute('aria-label') ?? el.textContent}: ${Math.round(box.width)} × ${Math.round(box.height)}`)
      .slice(0, 5)
  );

describe('every screen fits', () => {
  for (const [name, device] of Object.entries(SCREENS)) {
    it(name, async () => {
      const { page, errors, close } = await openApp({ ...device, files: [], library: studentLibrary() });
      try {
        for (const view of VIEWS) {
          await page.evaluate((hash) => (window.location.hash = hash), view);
          await wait(view === 'home' ? 700 : 450);
          expect([view, await outside(page)]).toEqual([view, []]);
          if ('hasTouch' in device) expect([view, await tooSmall(page)]).toEqual([view, []]);
        }
        for (const tab of RANK_TABS) {
          await page.getByTestId(`rank-tab-${tab}`).click();
          await wait(200);
          expect([tab, await outside(page)]).toEqual([tab, []]);
          if ('hasTouch' in device) expect([tab, await tooSmall(page)]).toEqual([tab, []]);
        }
        await page.evaluate(() => (window.location.hash = 'home'));
        await wait(300);
        const press = (button: string | RegExp) => page.getByRole('button', { name: button }).first().click();
        const fromMenu = async (item: string) => {
          await press('Open menu');
          await page.getByRole('dialog', { name: 'Menu' }).getByRole('button', { name: item }).click();
        };
        const windows: Record<string, () => Promise<unknown>> = {
          'Add lectures': () => press(/add playlist/i),
          Menu: () => press('Open menu'),
          Customize: () => fromMenu('Customize'),
          Flashcards: () => fromMenu('Flashcards'),
          Search: () => fromMenu('Search'),
          'Edit playlist': () => press(/^Edit: /),
          'Delete this playlist?': () => press(/^Delete: /),
        };
        for (const [title, open] of Object.entries(windows)) {
          await open();
          const dialog = page.getByRole('dialog', { name: title });
          await dialog.waitFor();
          await wait(250);
          expect([title, await outside(page)]).toEqual([title, []]);
          if ('hasTouch' in device) expect([title, await tooSmall(page)]).toEqual([title, []]);
          await page.keyboard.press('Escape');
          await dialog.waitFor({ state: 'detached' });
        }
        expect(await page.getByRole('heading', { level: 1 }).first().isVisible()).toBe(true);
        expect(errors).toEqual([]);
      } finally {
        await close();
      }
    });
  }
});
