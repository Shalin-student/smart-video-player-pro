const TEXT_INPUTS = new Set(['text', 'search', 'url', 'email', 'number', 'password', 'tel', 'date', 'time', 'datetime-local', 'month', 'week', '']);

function isTextField(el: Element | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  if (el.tagName === 'INPUT') return TEXT_INPUTS.has((el as HTMLInputElement).type);
  return el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable;
}

/** While the student types anywhere, no single-key shortcut may fire. */
export function isTyping(event: Event): boolean {
  return isTextField(event.target as Element | null) || isTextField(document.activeElement);
}

/**
 * How the focus came to where it is. The browser alone does not tell: for `:focus-visible` a clicked button
 * counts as reached with the keyboard as soon as any key is pressed.
 */
let clicked = false;
if (typeof window !== 'undefined') {
  let tab = false;
  window.addEventListener('keydown', (event) => (tab = event.key === 'Tab'), true);
  window.addEventListener('focusin', () => tab && (clicked = false), true);
  window.addEventListener(
    'pointerdown',
    () => {
      tab = false;
      clicked = true;
    },
    true
  );
}

/** A button reached with the Tab key keeps its normal Space and Enter. After a click, the keys belong to the player. */
export function isKeyboardFocused(target: EventTarget | null): boolean {
  return (
    !clicked &&
    target instanceof HTMLElement &&
    target.matches('button, a[href], summary, [role="button"], [role="tab"], [role="slider"], input') &&
    target.matches(':focus-visible')
  );
}

const CLICKABLE = 'button, a, summary, [role="button"], [role="tab"], [role="slider"], input[type="range"], input[type="checkbox"]';

/**
 * After a click with the mouse or a finger, a button does not keep the focus: no frame around it, and Enter does
 * not press it again. A window that opened with the click keeps its focus, because it has keys of its own.
 */
export function releaseClickedControls(root: HTMLElement | Document = document): () => void {
  const release = (event: Event) => {
    if (event.type === 'click' && (event as MouseEvent).detail === 0) return; // pressed with the keyboard
    window.setTimeout(() => {
      const el = document.activeElement;
      if (el instanceof HTMLElement && el.matches(CLICKABLE) && !el.closest('[aria-modal="true"]')) el.blur();
    }, 0);
  };
  root.addEventListener('click', release, true);
  root.addEventListener('pointerup', release, true);
  return () => {
    root.removeEventListener('click', release, true);
    root.removeEventListener('pointerup', release, true);
  };
}
