import { ask } from './bridge';

/** Brightness and volume of the phone, from 0 to 1, as they were known last. */
export const levels = { brightness: 0.5, volume: 0.5, steps: 15 };

/** Asks Android again. The volume can be changed with the buttons of the phone at any time. */
export function refreshLevels(): void {
  for (const kind of ['brightness', 'volume'] as const) void ask<number>(kind).then((value) => (levels[kind] = value));
}

/** Changes a level and returns what the phone makes of it: the volume of a phone has only a few steps. */
export function setLevel(kind: 'brightness' | 'volume', wanted: number): number {
  const value = Math.max(kind === 'volume' ? 0 : 0.01, Math.min(1, wanted));
  levels[kind] = value;
  void ask(kind, { value });
  return kind === 'volume' ? Math.round(value * levels.steps) / levels.steps : value;
}
