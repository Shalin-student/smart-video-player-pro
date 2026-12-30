import { Message, readMessage } from './wire';

/** The way to one other device. */
export interface Link {
  /** False: through the helper, because the two devices cannot reach each other. */
  readonly isDirect: boolean;
  /** `isQuick`: the next one replaces it anyway, so a lost one does not matter. */
  send(message: Message, isQuick?: boolean): void;
  close(): void;
  onMessage: (message: Message) => void;
  /** The other side is gone. Not called after `close`. */
  onLost: () => void;
}

/** They only tell a device its own address in the internet. The lecture never goes there. */
const ADDRESS_HELPERS: RTCIceServer[] = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }];
const GATHER_MS = 2500;
/** Longer messages are cut into pieces of so many letters. */
const PIECE = 12_000;
const MOST_PIECES = 400;
const FULL = 1_000_000;
/** So long a connection may be silent before it counts as lost. */
const SILENT_MS = 9000;

export const canConnect = () => typeof RTCPeerConnection === 'function';

/** From device to device, with nothing in between. */
export class DirectLink implements Link {
  readonly isDirect = true;
  onMessage: (message: Message) => void = () => {};
  onLost: () => void = () => {};
  /** The connection stands. */
  onOpen: () => void = () => {};
  isOpen = false;
  private readonly connection = new RTCPeerConnection({ iceServers: ADDRESS_HELPERS });
  private readonly sure: RTCDataChannel;
  private readonly quick: RTCDataChannel;
  private readonly pieces = new Map<string, string[]>();
  private readonly queue: string[] = [];
  private silence = 0;
  private isClosed = false;

  constructor() {
    const { connection } = this;
    this.sure = connection.createDataChannel('sure', { negotiated: true, id: 1 });
    this.quick = connection.createDataChannel('quick', { negotiated: true, id: 2, ordered: false, maxRetransmits: 0 });
    this.sure.bufferedAmountLowThreshold = FULL / 4;
    this.sure.onbufferedamountlow = () => this.flush();
    this.sure.onopen = () => {
      this.isOpen = true;
      this.onOpen();
    };
    this.sure.onclose = () => this.lost();
    for (const channel of [this.sure, this.quick]) channel.onmessage = ({ data }) => typeof data === 'string' && this.read(data);
    connection.onconnectionstatechange = () => {
      window.clearTimeout(this.silence);
      const { connectionState: state } = connection;
      if (state === 'failed' || state === 'closed') this.lost();
      // A phone that changes from Wi-Fi to mobile data can come back
      else if (state === 'disconnected') this.silence = window.setTimeout(() => this.lost(), SILENT_MS);
    };
  }

  async offer(): Promise<string> {
    await this.connection.setLocalDescription(await this.connection.createOffer());
    return this.described();
  }
  async answer(offer: string): Promise<string> {
    await this.connection.setRemoteDescription({ type: 'offer', sdp: offer });
    await this.connection.setLocalDescription(await this.connection.createAnswer());
    return this.described();
  }
  async accept(answer: string): Promise<void> {
    if (this.connection.signalingState === 'have-local-offer') await this.connection.setRemoteDescription({ type: 'answer', sdp: answer });
  }
  /** With all ways to this device in it, so that one text is enough. */
  private async described(): Promise<string> {
    const { connection } = this;
    if (connection.iceGatheringState !== 'complete')
      await new Promise<void>((done) => {
        const timer = window.setTimeout(done, GATHER_MS);
        connection.addEventListener('icegatheringstatechange', () => {
          if (connection.iceGatheringState !== 'complete') return;
          window.clearTimeout(timer);
          done();
        });
      });
    return connection.localDescription!.sdp;
  }

  send(message: Message, isQuick = false): void {
    if (!this.isOpen || this.isClosed) return;
    const text = JSON.stringify(message);
    if (isQuick && text.length < PIECE) {
      if (this.quick.readyState === 'open' && this.quick.bufferedAmount < 60_000) this.quick.send(text);
      return;
    }
    if (text.length <= PIECE) this.queue.push(text);
    else {
      const id = Math.random().toString(36).slice(2, 10);
      const count = Math.ceil(text.length / PIECE);
      for (let i = 0; i < count; i++) this.queue.push(JSON.stringify({ piece: id, i, count, text: text.slice(i * PIECE, (i + 1) * PIECE) }));
    }
    this.flush();
  }
  private flush(): void {
    while (this.queue.length > 0 && this.sure.readyState === 'open' && this.sure.bufferedAmount < FULL) this.sure.send(this.queue.shift()!);
  }

  private read(data: string): void {
    let raw: unknown;
    try {
      raw = JSON.parse(data);
      const part = raw as { piece?: unknown; i?: unknown; count?: unknown; text?: unknown };
      if (part && typeof part.piece === 'string') {
        const whole = this.collect(part.piece, Number(part.i), Number(part.count), String(part.text));
        if (whole === null) return;
        raw = JSON.parse(whole);
      }
    } catch {
      return;
    }
    const message = readMessage(raw);
    if (message) this.onMessage(message);
  }
  private collect(id: string, i: number, count: number, text: string): string | null {
    if (!(count > 0 && count <= MOST_PIECES && i >= 0 && i < count)) return null;
    // Only a few at the same time: what is never finished must not fill the memory
    if (!this.pieces.has(id) && this.pieces.size >= 4) this.pieces.delete(this.pieces.keys().next().value!);
    const pieces = this.pieces.get(id) ?? [];
    pieces[i] = text;
    this.pieces.set(id, pieces);
    for (let k = 0; k < count; k++) if (pieces[k] === undefined) return null;
    this.pieces.delete(id);
    return pieces.join('');
  }

  private lost(): void {
    if (this.isClosed) return;
    this.close();
    this.onLost();
  }
  close(): void {
    if (this.isClosed) return;
    this.isClosed = true;
    this.isOpen = false;
    window.clearTimeout(this.silence);
    this.connection.close();
  }
}

const GATHER_MESSAGES_MS = 110;

/** Small messages through the lobby, scrambled, for two devices whose networks do not let them meet. */
export class HelperLink implements Link {
  readonly isDirect = false;
  onMessage: (message: Message) => void = () => {};
  onLost: () => void = () => {};
  private waiting: Message[] = [];
  private timer = 0;
  private silence = 0;
  private isClosed = false;

  constructor(private readonly publish: (messages: Message[]) => void) {
    this.heard();
  }

  /** What has come through the lobby for this link. */
  receive(raw: unknown): void {
    if (this.isClosed || !Array.isArray(raw)) return;
    this.heard();
    for (const one of raw.slice(0, 200)) {
      const message = readMessage(one);
      if (message) this.onMessage(message);
    }
  }
  private heard(): void {
    window.clearTimeout(this.silence);
    this.silence = window.setTimeout(() => {
      this.close();
      this.onLost();
    }, SILENT_MS * 2);
  }

  /** Several messages go together, because the helpers are slower and belong to everybody. */
  send(message: Message, isQuick = false): void {
    if (this.isClosed) return;
    if (isQuick)
      this.waiting = this.waiting.filter((old) => old.t !== message.t || ('from' in old && 'from' in message && old.from !== message.from));
    this.waiting.push(message);
    this.timer ||= window.setTimeout(() => {
      this.timer = 0;
      const messages = this.waiting;
      this.waiting = [];
      if (!this.isClosed && messages.length > 0) this.publish(messages);
    }, GATHER_MESSAGES_MS);
  }

  close(): void {
    // The last words still go out
    if (!this.isClosed && this.waiting.length > 0) this.publish(this.waiting);
    this.waiting = [];
    this.isClosed = true;
    window.clearTimeout(this.timer);
    window.clearTimeout(this.silence);
  }
}
