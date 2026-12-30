import { useEffect } from 'react';

/**
 * The keyboard of a phone lies over the page. While it is open, `--view-top` and `--view-height` tell the notebook
 * which part of the screen is still visible, so that the line that is typed is never hidden.
 */
export function useKeyboardRoom(): void {
  useEffect(() => {
    const view = window.visualViewport;
    if (!view) return;
    const { style } = document.documentElement;
    const clear = () => {
      style.removeProperty('--view-top');
      style.removeProperty('--view-height');
    };
    const measure = () => {
      const isOpen = view.scale < 1.05 && window.innerHeight - view.height > 120;
      if (!isOpen) {
        clear();
        return;
      }
      style.setProperty('--view-top', `${Math.round(view.offsetTop)}px`);
      style.setProperty('--view-height', `${Math.round(view.height)}px`);
      window.setTimeout(() => document.activeElement?.closest('.typing')?.scrollIntoView({ block: 'nearest' }), 60);
    };
    view.addEventListener('resize', measure);
    view.addEventListener('scroll', measure);
    return () => {
      view.removeEventListener('resize', measure);
      view.removeEventListener('scroll', measure);
      clear();
    };
  }, []);
}
