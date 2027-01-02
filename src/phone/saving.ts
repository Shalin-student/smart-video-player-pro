import { ask, tell } from './bridge';

/** One message must not be too large. A multiple of 3, so that the parts fit together as text. */
const PART = 3 * 128 * 1024;

const asText = (part: Blob) =>
  new Promise<string>((done, fail) => {
    const reader = new FileReader();
    reader.onload = () => done(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => fail(reader.error);
    reader.readAsDataURL(part);
  });

interface SavedFile {
  uri: string;
  type: string;
}

/** Hands a file to Android, in parts. Null when the student changed his mind. */
async function hand(content: Blob, name: string, how: { share?: boolean; text?: string }): Promise<SavedFile | null> {
  const file = await ask<number | null>('saveBegin', { name, type: content.type, share: how.share });
  if (file === null) return null;
  for (let at = 0; at < content.size; at += PART) await ask('savePart', { file, part: await asText(content.slice(at, at + PART)) });
  return ask<SavedFile | null>('saveEnd', { file, text: how.text });
}

/** Tells the app that a file is in the downloads now (see App.tsx). */
export const SAVED = 'phone:saved';
export type SavedEvent = CustomEvent<{ name: string; open: () => void } | { name: string; failed: true }>;

/** A click on a download link saves the file in the downloads of the phone. */
export function onDownload(event: MouseEvent): void {
  const link = (event.target as Element | null)?.closest?.<HTMLAnchorElement>('a[download]');
  if (!link) return;
  event.preventDefault();
  const name = link.download || 'file';
  // At once: the address may be given back soon
  void fetch(link.href)
    .then((answer) => answer.blob())
    .then((content) => hand(content, name, {}))
    .then(
      (file) => file && window.dispatchEvent(new CustomEvent(SAVED, { detail: { name, open: () => tell('open', file) } })),
      () => window.dispatchEvent(new CustomEvent(SAVED, { detail: { name, failed: true } }))
    );
}

/** The share window of Android, in place of `navigator.share`, which a page inside of an app does not have. */
export async function share({ title, text, url, files }: ShareData): Promise<void> {
  const words = [text ?? title, url].filter(Boolean).join('\n');
  const file = files?.[0];
  if (file) await hand(file, file.name, { share: true, text: words });
  else tell('share', { text: words });
}
