import type { Page } from 'playwright-core';
import { afterEach, describe, expect, it } from 'vitest';
import { openApp, wait } from './app';
import { openDay } from '../src/game/engine';
import { studentLibrary } from './library';

const touch = { hasTouch: true, isMobile: true };
const SIZES: [number, number, object?][] = [
  [320, 568, touch],
  [360, 780, touch],
  [430, 932, touch],
  [820, 1180, touch],
  [1024, 768],
  [1536, 864],
];

let app: Awaited<ReturnType<typeof openApp>>;
afterEach(async () => {
  const { errors } = app;
  await app.close();
  expect(errors).toEqual([]);
});

const openWay = async (options: Parameters<typeof openApp>[0] = {}, seen?: number, isStill = false) => {
  app = await openApp({ files: [], library: studentLibrary(), ...options });
  const { page } = app;
  if (isStill) await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.getByTestId('cheers').getByRole('button', { name: 'Close' }).click();
  if (seen !== undefined) await page.evaluate((from) => localStorage.setItem('svpp-way-seen', String(from)), seen);
  await page.keyboard.press('Alt+6');
  await page.getByTestId('rank-tab-rank').click();
  await page.getByTestId('land-6').waitFor();
  if (isStill) await page.locator('.walker.is-there').waitFor();
  return page;
};
/** The library of a student with this rating. */
const libraryAt = (rating: number) => {
  const library = openDay(studentLibrary(), new Date());
  return { ...library, game: { ...library.game, rating, best: rating, history: [[library.game.day, rating] as [string, number]] } };
};

/** Words, stones, badges and Taara that lie on each other. */
const collisions = (page: Page) =>
  page.evaluate(() => {
    const boxOf = (el: Element) => {
      if (el.matches('.stone, .stop-badge, .stop-here, .walker-says')) return el.getBoundingClientRect();
      // The words themselves, and not the empty rest of their line
      const lines: DOMRect[] = [];
      const nodes = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      const range = document.createRange();
      while (nodes.nextNode()) {
        range.selectNode(nodes.currentNode);
        lines.push(...range.getClientRects());
      }
      const [left, top] = [Math.min(...lines.map((line) => line.left)), Math.min(...lines.map((line) => line.top))];
      return new DOMRect(left, top, Math.max(...lines.map((line) => line.right)) - left, Math.max(...lines.map((line) => line.bottom)) - top);
    };
    const found: string[] = [];
    for (const land of document.querySelectorAll('.land')) {
      const parts = [
        ...land.querySelectorAll('header h3, header p, .stop h4, .stop-here, .stop-about, .stop-saying, .stone, .stop-badge, .walker-says'),
      ].map((el) => ({ name: `${el.className || el.tagName}: ${el.textContent!.trim().slice(0, 30)}`, box: boxOf(el) }));
      const frame = land.getBoundingClientRect();
      parts.forEach(({ name, box }, i) => {
        if (box.left < frame.left - 1 || box.right > frame.right + 1 || box.bottom > frame.bottom + 1) found.push(`${name} leaves its land`);
        for (const other of parts.slice(i + 1)) {
          const wide = Math.min(box.right, other.box.right) - Math.max(box.left, other.box.left);
          const high = Math.min(box.bottom, other.box.bottom) - Math.max(box.top, other.box.top);
          // Lines of letters are higher than the letters, so two of them may touch a little. A badge is round
          if (wide > (/badge/.test(name + other.name) ? 9 : 3) && high > 5)
            found.push(`${name} lies on ${other.name} (${Math.round(wide)} × ${Math.round(high)})`);
        }
      });
    }
    return found;
  });

describe('The way of a student', () => {
  for (const [width, height, device] of SIZES)
    it(`has every rank on its own line, and nothing on top of each other, on a screen of ${width} × ${height}`, async () => {
      const page = await openWay({ viewport: { width, height }, ...device }, undefined, true);
      const tops = await page
        .locator('.stop')
        .evaluateAll((stops) => stops.map((stop) => Math.round(stop.getBoundingClientRect().top + window.scrollY)));
      expect(tops.length).toBe(21);
      for (let i = 1; i < tops.length; i++) expect(tops[i] - tops[i - 1]).toBeGreaterThan(130);
      expect(await collisions(page)).toEqual([]);
    });

  // Everybody begins at 0. Right after a new rank, she sits next to its words
  it.each([
    [0, 360, 780, touch],
    [2800, 320, 568, touch],
    [4410, 430, 932, touch],
    [30, 1024, 768, {}],
    [3310, 1536, 864, {}],
  ])('hides no words behind what Taara says, with a rating of %i on a screen of %i × %i', async (rating, width, height, device) => {
    const page = await openWay({ library: libraryAt(rating), viewport: { width, height }, ...device }, undefined, true);
    expect(await page.locator('.walker-says').innerText()).toMatch(/points?\s+to /);
    // Her words come up softly
    await wait(500);
    expect(await collisions(page)).toEqual([]);
  });

  it('ends at GOD: no star, no step and no road after him', async () => {
    const page = await openWay({ library: libraryAt(12_345) }, undefined, true);
    expect((await page.getByTestId('rank-name').innerText()).trim()).toBe('GOD');
    expect(await page.getByTestId('rank-card').innerText()).toContain('Nothing is above GOD.');
    expect(await page.getByTestId('land-6').locator('.road').count()).toBe(3);
    expect(await page.getByTestId('land-5').locator('.road').count()).toBe(4);
    expect(await page.locator('.walker-says').innerText()).toMatch(/The road ends here/);
    expect(await page.getByTestId('rank-card').innerText()).not.toMatch(/★|Next:/);
    await page.keyboard.press('Alt+2');
    expect(await page.getByTestId('rank-strip').innerText()).toMatch(/^GOD\s+12,345\s+The end of the road/);
  });

  it('shows the place of the student, where Taara runs to and jumps for joy', async () => {
    const page = await openWay();
    const place = page.locator('[aria-current="step"]');
    expect(await place.count()).toBe(1);
    const name = (await page.getByTestId('rank-name').innerText()).trim();
    expect(await place.locator('h4').innerText()).toContain(name);
    await page.getByTestId('to-my-place').click();
    const walker = page.getByTestId('walker');
    const left = async () => (await walker.boundingBox())!.x;
    await expect.poll(async () => Math.round((await place.boundingBox())!.y), { timeout: 4000 }).toBeGreaterThan(100);
    const from = await left();
    await expect.poll(() => walker.getAttribute('class'), { timeout: 6000 }).toContain('is-there');
    expect(Math.abs((await left()) - from)).toBeGreaterThan(1);
    expect(await walker.locator('.walker-says').innerText()).toMatch(/^\d[\d,]* points?\s+to \S/);
    // The road is yellow up to her boots
    const lit = await page.locator('.road-lit.is-growing').evaluate((path: SVGPathElement) => 1 - Number(path.style.strokeDashoffset));
    expect(lit).toBeGreaterThan(0.05);
    expect(lit).toBeLessThan(0.98);
    const picture = () => walker.locator('canvas').evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL().length);
    const calm = await picture();
    await walker.locator('canvas').click();
    await wait(450);
    expect(Math.abs((await picture()) - calm)).toBeGreaterThan(20);
  });

  it('gives a new rank its colours while the student looks, and only once', async () => {
    const page = await openWay({}, 1000);
    const first = page.getByTestId('stop-abhyasi');
    expect(await page.getByTestId('stop-shishya').getAttribute('class')).toContain('has-colour');
    expect(await first.getAttribute('class')).not.toContain('has-colour');
    await wait(1200);
    // Nobody has seen it yet
    expect(await first.getAttribute('class')).not.toContain('has-colour');
    await first.scrollIntoViewIfNeeded();
    await first.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await expect.poll(() => first.getAttribute('class'), { timeout: 4000 }).toContain('is-new');
    expect(await page.evaluate(() => Number(localStorage.getItem('svpp-way-seen')))).toBeGreaterThanOrEqual(1100);
    await page.getByTestId('rank-tab-today').click();
    await page.getByTestId('rank-tab-rank').click();
    expect(await first.getAttribute('class')).toContain('has-colour');
    expect(await first.getAttribute('class')).not.toContain('is-new');
  });

  it('shows the colours of a rank that still waits, as long as the mouse is on it', async () => {
    const page = await openWay();
    const god = page.getByTestId('stop-god');
    await god.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    expect(await god.getAttribute('class')).not.toContain('has-colour');
    await god.locator('h4').hover();
    await expect.poll(() => god.getAttribute('class')).toContain('has-colour');
    await page.mouse.move(2, 2);
    await expect.poll(() => god.getAttribute('class')).not.toContain('has-colour');
  });
});
