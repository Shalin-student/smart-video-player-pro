export type MiniCorner = 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left';

export function snapToNearestCorner(
  clientX: number,
  clientY: number,
  viewportWidth: number,
  viewportHeight: number
): MiniCorner {
  const isRight = clientX >= viewportWidth / 2;
  const isBottom = clientY >= viewportHeight / 2;
  if (isBottom && isRight) return 'bottom-right';
  if (isBottom && !isRight) return 'bottom-left';
  if (!isBottom && isRight) return 'top-right';
  return 'top-left';
}

export function reorderArray<T>(list: T[], fromIndex: number, toIndex: number): T[] {
  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= list.length ||
    toIndex >= list.length
  ) {
    return list;
  }
  const copy = list.slice();
  const [moved] = copy.splice(fromIndex, 1);
  copy.splice(toIndex, 0, moved);
  return copy;
}
