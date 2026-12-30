import { RefObject, useCallback, useState } from 'react';

export interface DragPlace {
  x: number;
  y: number;
}

/** Moves a box with the mouse, a finger or a pen and keeps it inside its parent (or the window). */
export function useDrag(box: RefObject<HTMLElement | null>, inside: 'parent' | 'window', minTop = 8) {
  const [place, setPlace] = useState<DragPlace | null>(null);
  const [dragging, setDragging] = useState(false);

  const startDrag = useCallback(
    (event: React.PointerEvent<HTMLElement>) => {
      const el = box.current;
      if (event.button !== 0 || !el || (event.target as HTMLElement).closest('button')) return;
      event.preventDefault();
      event.stopPropagation();
      const own = el.getBoundingClientRect();
      const area =
        inside === 'parent' && el.offsetParent ? el.offsetParent.getBoundingClientRect() : new DOMRect(0, 0, window.innerWidth, window.innerHeight);
      const grab = { x: event.clientX - own.left, y: event.clientY - own.top };
      const move = (e: PointerEvent) =>
        setPlace({
          x: Math.max(8, Math.min(area.width - own.width - 8, e.clientX - area.left - grab.x)),
          y: Math.max(minTop, Math.min(area.height - own.height - 8, e.clientY - area.top - grab.y)),
        });
      const end = () => {
        setDragging(false);
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', end);
        window.removeEventListener('pointercancel', end);
      };
      setDragging(true);
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', end);
      window.addEventListener('pointercancel', end);
    },
    [box, inside, minTop]
  );

  const reset = useCallback(() => setPlace(null), []);
  return { place, dragging, startDrag, reset };
}
