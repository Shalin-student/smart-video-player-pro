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

/** A button reached with the Tab key keeps its normal Space and Enter. */
export function isKeyboardFocused(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    target.matches('button, a[href], summary, [role="button"], [role="tab"], [role="slider"], input') &&
    target.matches(':focus-visible')
  );
}

/**
 * After a click with the mouse or a finger, a button must not keep the focus: otherwise the next
 * Space presses that button again instead of Play / Pause.
 */
export function releaseClickedControls(root: HTMLElement | Document = document): () => void {
  const release = (event: Event) => {
    if (event instanceof MouseEvent && event.detail === 0) return; // pressed with the keyboard
    window.setTimeout(() => {
      const el = document.activeElement;
      if (
        el instanceof HTMLElement &&
        el.matches('button, a, summary, [role="button"], [role="tab"], [role="slider"], input[type="range"], input[type="checkbox"]')
      )
        el.blur();
    }, 0);
  };
  root.addEventListener('click', release, true);
  root.addEventListener('pointerup', release, true);
  return () => {
    root.removeEventListener('click', release, true);
    root.removeEventListener('pointerup', release, true);
  };
}
