/** Letters and numbers that nobody mixes up when he reads them aloud: no 0 and O, no 1, I and L, no U and V. */
const LETTERS = 'ABCDEFGHJKMNPQRSTWXYZ23456789';
const LENGTH = 8;

export function newCode(): string {
  let code = '';
  while (code.length < LENGTH)
    for (const byte of crypto.getRandomValues(new Uint8Array(16)))
      if (code.length < LENGTH && byte < LETTERS.length * Math.floor(256 / LETTERS.length)) code += LETTERS[byte % LETTERS.length];
  return code;
}
/** `ABCD-2345` */
export const showCode = (code: string) => `${code.slice(0, 4)}-${code.slice(4)}`;

/** Reads a code out of what somebody typed or pasted, also out of a link. Null when there is none. */
export function readCode(text: string): string | null {
  const inLink = /[#?&/]join=([\w-]+)/i.exec(text)?.[1];
  const code = (inLink ?? text).toUpperCase().replace(/[\s\-_.]/g, '');
  return code.length === LENGTH && [...code].every((letter) => LETTERS.includes(letter)) ? code : null;
}

export interface RoomKeys {
  /** Where the lobby is. It says nothing about the code. */
  topic: string;
  key: CryptoKey;
}
const encoder = new TextEncoder();

/** The helpers only see the topic and scrambled messages. Both come from the code, which never leaves the devices. */
export async function keysOf(code: string): Promise<RoomKeys> {
  const secret = await crypto.subtle.importKey('raw', encoder.encode(code), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: 'PBKDF2', hash: 'SHA-256', salt: encoder.encode('smart-video-player-pro/room/1'), iterations: 210_000 },
      secret,
      384
    )
  );
  const topic = [...bits.slice(0, 16)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  const key = await crypto.subtle.importKey('raw', bits.slice(16), 'AES-GCM', false, ['encrypt', 'decrypt']);
  return { topic: `svpp/${topic}`, key };
}

export async function seal(key: CryptoKey, message: unknown): Promise<Uint8Array<ArrayBuffer>> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoder.encode(JSON.stringify(message))));
  const all = new Uint8Array(iv.length + sealed.length);
  all.set(iv);
  all.set(sealed, iv.length);
  return all;
}
/** Null when it was not made with the same code. */
export async function unseal(key: CryptoKey, content: Uint8Array<ArrayBuffer>): Promise<unknown> {
  try {
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: content.slice(0, 12) }, key, content.slice(12));
    return JSON.parse(new TextDecoder().decode(plain));
  } catch {
    return null;
  }
}
