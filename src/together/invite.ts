import { cleanName, LANGUAGE } from './wire';

/** What two friends send each other in a chat when there is no helper: first the invite, then the answer to it. */
export interface Letter {
  kind: 'invite' | 'answer';
  /** Belongs to one place in the room. */
  id: string;
  name: string;
  sdp: string;
}

const toText = (bytes: Uint8Array) => {
  let text = '';
  for (let i = 0; i < bytes.length; i += 4096) text += String.fromCharCode(...bytes.subarray(i, i + 4096));
  return btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const toBytes = (text: string) => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (letter) => letter.charCodeAt(0));
const through = async (bytes: Uint8Array<ArrayBuffer>, stream: ReadableWritablePair<Uint8Array<ArrayBuffer>, BufferSource>) =>
  new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());

/** Lines that a data connection does not need. Without them the text is much shorter. */
const NEEDLESS = /^a=(extmap|msid|ice-options|rtcp|max-message-size)|^b=|^a=candidate:.* (tcp|TCP) /;
const shorter = (sdp: string) =>
  sdp
    .split(/\r?\n/)
    .filter((line) => line && !NEEDLESS.test(line))
    .join('\n');

/** `z`: packed, `p`: plain, for old browsers. */
export async function writeLetter({ kind, id, name, sdp }: Letter): Promise<string> {
  const plain = new TextEncoder().encode(JSON.stringify([LANGUAGE, kind === 'invite' ? 0 : 1, id, name, shorter(sdp)]));
  try {
    return `z${toText(await through(plain, new CompressionStream('deflate-raw')))}`;
  } catch {
    return `p${toText(plain)}`;
  }
}

/** Finds the letter in what somebody pasted: only the letter, a link with it, or a whole chat message. Null when there is none. */
export async function readLetter(pasted: string): Promise<Letter | null> {
  const found = /(?:invite=|answer=|answer:\s*)([zp][\w-]{80,})/i.exec(pasted)?.[1] ?? /(?:^|\s)([zp][\w-]{80,})(?:\s|$)/.exec(pasted)?.[1];
  if (!found) return null;
  try {
    const bytes = toBytes(found.slice(1));
    const plain = found[0] === 'z' ? await through(bytes, new DecompressionStream('deflate-raw')) : bytes;
    const [language, kind, id, name, sdp] = JSON.parse(new TextDecoder().decode(plain)) as unknown[];
    if (language !== LANGUAGE || typeof id !== 'string' || typeof sdp !== 'string' || !sdp.startsWith('v=0')) return null;
    return { kind: kind === 0 ? 'invite' : 'answer', id: id.slice(0, 40), name: cleanName(name), sdp: `${sdp.split('\n').join('\r\n')}\r\n` };
  } catch {
    return null;
  }
}

export const inviteLink = (letter: string) => `${window.location.origin}${window.location.pathname}#invite=${letter}`;
export const joinLink = (code: string) => `${window.location.origin}${window.location.pathname}#join=${code}`;
