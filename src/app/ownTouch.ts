const useUp = (event: TouchEvent) => {
  // In a text, a finger still marks words
  if (event.cancelable && !(event.target instanceof HTMLTextAreaElement)) event.preventDefault();
};

/**
 * For parts that move with the finger (`touch-action: none`). After a quick swipe, Chrome goes on with that movement for up to a
 * second, although nothing can scroll there. The next tap then only ends it, and the button under the finger hears nothing.
 * A movement that the page has used up has no such end. React cannot do that in `onTouchMove`, so this is a `ref`.
 */
export function ownTouch(el: HTMLElement | null): () => void {
  el?.addEventListener('touchmove', useUp, { passive: false });
  return () => el?.removeEventListener('touchmove', useUp);
}
