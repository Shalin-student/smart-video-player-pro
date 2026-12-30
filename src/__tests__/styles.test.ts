import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const folder = join(__dirname, '../styles');

/** Parts of the player that are always loaded together, so sharing the class is on purpose. */
const SHARED = ['study', 'study-side-body', 'study-side-head'];

describe('styles', () => {
  it('no class has two owners', () => {
    // A screen loads its styles when it is opened, and they stay. If two screens use the same class name,
    // the second one looks right until the student has visited the first one.
    const owners = new Map<string, Set<string>>();
    for (const file of readdirSync(folder).filter((name) => name.endsWith('.css')))
      for (const [, selectors] of readFileSync(join(folder, file), 'utf8')
        .replace(/\/\*[^]*?\*\//g, '')
        .matchAll(/([^{}]+)\{/g))
        for (const selector of selectors.split(',')) {
          const name = /^\.([\w-]+)$/.exec(selector.trim())?.[1];
          if (name) owners.set(name, (owners.get(name) ?? new Set()).add(file));
        }
    expect(owners.size).toBeGreaterThan(200);
    const twice = [...owners]
      .filter(([name, where]) => where.size > 1 && !SHARED.includes(name))
      .map(([name, where]) => `.${name} in ${[...where].join(' and ')}`);
    expect(twice).toEqual([]);
  });
});
