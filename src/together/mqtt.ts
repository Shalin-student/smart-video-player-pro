/*
 * The small part of MQTT 3.1.1 that a lobby needs: one topic, and messages without a receipt.
 * Free public helpers speak it over a WebSocket, so the app needs no server of its own.
 */

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const joined = (...parts: Uint8Array[]): Uint8Array<ArrayBuffer> => {
  const all = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    all.set(part, at);
    at += part.length;
  }
  return all;
};
const word = (text: string) => {
  const bytes = encoder.encode(text);
  return joined(Uint8Array.of(bytes.length >> 8, bytes.length & 255), bytes);
};

function packet(head: number, ...body: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const content = joined(...body);
  const size: number[] = [];
  for (let left = content.length; ;) {
    const part = left % 128;
    left = Math.floor(left / 128);
    size.push(left > 0 ? part | 128 : part);
    if (left === 0) break;
  }
  return joined(Uint8Array.of(head, ...size), content);
}
export const connectPacket = (client: string, keepAlive: number) =>
  packet(0x10, word('MQTT'), Uint8Array.of(4, 2, keepAlive >> 8, keepAlive & 255), word(client));
export const subscribePacket = (topic: string) => packet(0x82, Uint8Array.of(0, 1), word(topic), Uint8Array.of(0));
export const publishPacket = (topic: string, content: Uint8Array) => packet(0x30, word(topic), content);
export const pingPacket = () => packet(0xc0);

export type Packet =
  { kind: 'connected'; isOk: boolean } | { kind: 'subscribed' } | { kind: 'message'; topic: string; content: Uint8Array<ArrayBuffer> };

/** Packets can come in pieces, or several of them at once. */
export class PacketReader {
  private rest: Uint8Array<ArrayBuffer> = new Uint8Array(0);

  push(bytes: Uint8Array): Packet[] {
    this.rest = joined(this.rest, bytes);
    const found: Packet[] = [];
    for (;;) {
      const next = this.next();
      if (next === undefined) return found;
      if (next) found.push(next);
    }
  }

  /** Undefined: there is no whole packet left. Null: one that nobody needs. */
  private next(): Packet | null | undefined {
    const { rest } = this;
    let size = 0;
    let at = 1;
    for (let factor = 1; ; factor *= 128) {
      if (at >= rest.length || at > 4) return undefined;
      const byte = rest[at++];
      size += (byte & 127) * factor;
      if (byte < 128) break;
    }
    if (rest.length < at + size) return undefined;
    const head = rest[0];
    const body = rest.slice(at, at + size);
    this.rest = rest.slice(at + size);
    if (head >> 4 === 2) return { kind: 'connected', isOk: body[1] === 0 };
    if (head >> 4 === 9) return { kind: 'subscribed' };
    if (head >> 4 !== 3) return null;
    const length = (body[0] << 8) | body[1];
    // Only messages without a receipt are asked for. Others have a number behind the topic
    const from = 2 + length + ((head & 6) > 0 ? 2 : 0);
    return { kind: 'message', topic: decoder.decode(body.slice(2, 2 + length)), content: body.slice(from) };
  }
}

const KEEP_ALIVE_S = 45;
const PATIENCE_MS = 9000;
const WAITS_MS = [700, 2000, 5000, 12_000];

/** One helper. It connects again by itself until it is closed. */
export class Helper {
  isReady = false;
  private socket: WebSocket | null = null;
  private tries = 0;
  private timer = 0;
  private pulse = 0;
  private isClosed = false;

  constructor(
    private readonly url: string,
    private readonly topic: string,
    private readonly events: { onMessage: (content: Uint8Array<ArrayBuffer>) => void; onChange: () => void }
  ) {
    this.connect();
  }

  publish(content: Uint8Array): void {
    if (this.isReady) this.socket?.send(publishPacket(this.topic, content));
  }

  close(): void {
    this.isClosed = true;
    this.drop();
  }

  private drop(): void {
    window.clearTimeout(this.timer);
    window.clearInterval(this.pulse);
    const { socket } = this;
    this.socket = null;
    if (socket) {
      socket.onopen = socket.onmessage = socket.onclose = socket.onerror = null;
      socket.close();
    }
    if (this.isReady) {
      this.isReady = false;
      this.events.onChange();
    }
  }

  private again(): void {
    this.drop();
    if (this.isClosed) return;
    this.timer = window.setTimeout(() => this.connect(), WAITS_MS[Math.min(this.tries++, WAITS_MS.length - 1)]);
  }

  private connect(): void {
    let socket: WebSocket;
    try {
      socket = new WebSocket(this.url, 'mqtt');
    } catch {
      this.again();
      return;
    }
    this.socket = socket;
    socket.binaryType = 'arraybuffer';
    const reader = new PacketReader();
    this.timer = window.setTimeout(() => this.again(), PATIENCE_MS);
    socket.onopen = () => socket.send(connectPacket(`svpp-${crypto.getRandomValues(new Uint32Array(2)).join('')}`, KEEP_ALIVE_S));
    socket.onclose = socket.onerror = () => this.again();
    socket.onmessage = ({ data }: MessageEvent<ArrayBuffer>) => {
      for (const found of reader.push(new Uint8Array(data))) {
        if (found.kind === 'connected') {
          if (found.isOk) socket.send(subscribePacket(this.topic));
          else this.again();
        } else if (found.kind === 'subscribed') {
          window.clearTimeout(this.timer);
          this.tries = 0;
          this.isReady = true;
          this.pulse = window.setInterval(() => socket.readyState === WebSocket.OPEN && socket.send(pingPacket()), KEEP_ALIVE_S * 700);
          this.events.onChange();
        } else if (found.topic === this.topic) this.events.onMessage(found.content);
      }
    };
  }
}
