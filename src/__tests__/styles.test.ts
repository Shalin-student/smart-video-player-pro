import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = join(__dirname, '..');
const folder = join(src, 'styles');
const styles = readdirSync(folder)
  .filter((name) => name.endsWith('.css'))
  .map((name) => join(folder, name));

/** The style files that say how each class looks. */
function findOwners(): Map<string, Set<string>> {
  const owners = new Map<string, Set<string>>();
  for (const file of styles)
    for (const [, selectors] of readFileSync(file, 'utf8')
      .replace(/\/\*[^]*?\*\//g, '')
      .matchAll(/([^{}]+)\{/g))
      for (const selector of selectors.split(',')) {
        const name = /^\.([\w-]+)$/.exec(selector.trim())?.[1];
        if (name) owners.set(name, (owners.get(name) ?? new Set()).add(file));
      }
  return owners;
}

/** Every class in a `className`, also inside of a `${…}`. */
function classesIn(code: string): Set<string> {
  const names = new Set<string>();
  const take = (text: string) => text.split(/\s+/).forEach((word) => names.add(word));
  /** Reads from an opening quote or bracket to the place after its end. */
  const read = (at: number): number => {
    const open = code[at];
    if (open === "'" || open === '"') {
      const end = code.indexOf(open, at + 1);
      take(code.slice(at + 1, end));
      return end + 1;
    }
    let i = at + 1;
    let text = '';
    while (code[i] !== (open === '`' ? '`' : '}')) {
      if (open === '`' && !(code[i] === '$' && code[i + 1] === '{')) text += code[i++];
      else if (open === '`') i = read(i + 1);
      else if ('\'"`{'.includes(code[i])) i = read(i);
      else i++;
    }
    take(text);
    return i + 1;
  };
  for (const { 0: found, index } of code.matchAll(/className=/g)) read(index + found.length);
  return names;
}

interface Part {
  code: string;
  /** What comes together with it, and what it asks for later. */
  now: Set<string>;
  later: Set<string>;
  styles: Set<string>;
}
function readParts(): Map<string, Part> {
  const files = (readdirSync(src, { recursive: true }) as string[])
    .filter((name) => /\.tsx?$/.test(name) && !name.includes('__tests__'))
    .map((name) => join(src, name));
  const find = (from: string, name: string) =>
    ['', '.tsx', '.ts'].map((end) => resolve(dirname(from), name) + end).find((path) => existsSync(path) && statSync(path).isFile());
  return new Map(
    files.map((file) => {
      const code = readFileSync(file, 'utf8');
      const part: Part = { code, now: new Set(), later: new Set(), styles: new Set() };
      for (const [, name, lazy] of code.matchAll(
        /(?:^(?:import|export)\s(?!type\s)(?:[^'";]*?\sfrom\s)?\s*'(\.[^']+)')|(?:import\(\s*'(\.[^']+)'\s*\))/gm
      )) {
        const path = find(file, name ?? lazy);
        if (path?.endsWith('.css')) part.styles.add(path);
        else if (path && /\.tsx?$/.test(path)) (lazy ? part.later : part.now).add(path);
      }
      return [file, part];
    })
  );
}

/** Parts of the player that are always loaded together, so sharing the class is on purpose. */
const SHARED = ['study', 'study-side-body', 'study-side-head'];
/** Boxes around a part that comes later. It brings their styles, and before that they are empty. */
const WAITS = [
  '.study in App.tsx',
  '.mini-host in App.tsx',
  '.player in App.tsx',
  '.tg-window in App.tsx',
  '.together-side in player/VideoStage.tsx',
];

describe('styles', () => {
  it('no class has two owners', () => {
    // A screen loads its styles when it is opened, and they stay. If two screens use the same class name,
    // the second one looks right until the student has visited the first one.
    const owners = findOwners();
    expect(owners.size).toBeGreaterThan(200);
    const twice = [...owners]
      .filter(([name, where]) => where.size > 1 && !SHARED.includes(name))
      .map(([name, where]) => `.${name} in ${[...where].map((path) => relative(folder, path)).join(' and ')}`);
    expect(twice).toEqual([]);
  });

  it('every part brings the styles of its classes with it', () => {
    // The app starts with few styles, and a screen brings its own ones. A class that belongs to another screen
    // looks right only after the student was there.
    const parts = readParts();
    const start = join(src, 'main.tsx');
    /** The styles that come together with a part. */
    const brings = (file: string, seen = new Set<string>()): Set<string> => {
      seen.add(file);
      const { now, styles: own } = parts.get(file)!;
      return new Set([...own, ...[...now].filter((next) => !seen.has(next)).flatMap((next) => [...brings(next, seen)])]);
    };
    const own = new Map([...parts.keys()].map((file) => [file, brings(file)]));
    // What is there already, whoever asks for the part
    const there = new Map([...parts.keys()].map((file) => [file, new Set(file === start ? [] : styles)]));
    for (let changed = true; changed;) {
      changed = false;
      for (const file of parts.keys()) {
        const from = [...parts].filter(([, part]) => part.now.has(file) || part.later.has(file)).map(([path]) => path);
        const now = new Set([...there.get(file)!].filter((style) => from.every((path) => there.get(path)!.has(style) || own.get(path)!.has(style))));
        if (now.size < there.get(file)!.size) {
          there.set(file, now);
          changed = true;
        }
      }
    }
    const owners = findOwners();
    const missing = [...parts].flatMap(([file, { code }]) =>
      [...classesIn(code)]
        .filter((name) => owners.has(name) && ![...owners.get(name)!].some((style) => own.get(file)!.has(style) || there.get(file)!.has(style)))
        .map((name) => `.${name} in ${relative(src, file).replaceAll('\\', '/')}`)
    );
    expect(missing.filter((line) => !WAITS.includes(line))).toEqual([]);
  });
});
