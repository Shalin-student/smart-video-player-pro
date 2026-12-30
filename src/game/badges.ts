/** The badge pictures of the ranks. A picture is loaded when it is shown for the first time. */
const FILES = import.meta.glob<string>('../assets/ranks/*.webp', { eager: true, query: '?url', import: 'default' });
/** The same pictures for small places, with a fifth of the bytes. */
const SMALL = import.meta.glob<string>('../assets/ranks/small/*.webp', { eager: true, query: '?url', import: 'default' });

export const badgeOf = (id: string, isSmall = false): string =>
  (isSmall ? SMALL[`../assets/ranks/small/${id}.webp`] : FILES[`../assets/ranks/${id}.webp`]) ?? '';

const pictures = new Map<string, Promise<HTMLImageElement | null>>();

/** The badge as something that a canvas can draw. Null when it cannot be loaded. */
export function loadBadge(id: string): Promise<HTMLImageElement | null> {
  let picture = pictures.get(id);
  if (!picture) {
    picture = new Promise((resolve) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => {
        pictures.delete(id);
        resolve(null);
      };
      image.src = badgeOf(id);
    });
    pictures.set(id, picture);
  }
  return picture;
}
