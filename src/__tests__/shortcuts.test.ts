import { describe, expect, it } from 'vitest';
import { SHORTCUTS } from '../player/shortcutList';
import { commandFor, PlayerActions } from '../player/usePlayerShortcuts';

const press = (name: string): string[] => {
  const shiftKey = name.startsWith('Shift+');
  const key = name.replace('Shift+', '');
  const called: string[] = [];
  const actions = new Proxy({}, { get: (_, action: string) => () => called.push(action) }) as PlayerActions;
  commandFor({ key, code: key, shiftKey }, actions)?.();
  return called;
};
const listed = SHORTCUTS.flatMap((group) => group.items.flatMap((item) => item.press ?? []));

describe('keys in the guide', () => {
  it('all do something in the player', () => {
    for (const key of listed) expect([key, press(key).length]).toEqual([key, 1]);
  });

  it('are complete: no key of the player is missing', () => {
    const letters = [..."abcdefghijklmnopqrstuvwxyz0123456789,.<>[]\\/;'`-=?"];
    const others = [
      'ArrowLeft',
      'ArrowRight',
      'ArrowUp',
      'ArrowDown',
      'Escape',
      'Enter',
      'Tab',
      'Backspace',
      'Delete',
      'Home',
      'End',
      'PageUp',
      'PageDown',
      'F1',
    ];
    const works = [...letters, ...others].filter((key) => press(key).length > 0);
    expect(works.filter((key) => !listed.includes(key))).toEqual([]);
  });
});
