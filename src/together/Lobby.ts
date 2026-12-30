import { keysOf, RoomKeys, seal, unseal } from './code';
import { Helper } from './mqtt';

/** What is said in a lobby, before two devices are connected. `to` and `from` are names that only live as long as the room. */
export type LobbyMessage =
  | { say: 'knock'; from: string; name: string }
  | { say: 'offer'; to: string; sdp: string }
  | { say: 'answer'; from: string; sdp: string }
  /** The direct way does not work: both go on through the helper. */
  | { say: 'helper'; to: string }
  | { say: 'full'; to: string }
  | { say: 'mail'; from: string; to: string; mail: unknown[] };

/** Free helpers that everybody may use. They pass on scrambled messages, and one of them is enough. */
const HELPERS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt', 'wss://test.mosquitto.org:8081/mqtt'];
/** Schools and tests can use their own ones. */
const OWN_HELPERS = 'svpp-together-helpers';
const REMEMBERED = 300;

function helpers(): string[] {
  try {
    const own: unknown = JSON.parse(localStorage.getItem(OWN_HELPERS) ?? 'null');
    if (Array.isArray(own) && own.length > 0 && own.every((url) => typeof url === 'string' && /^wss?:\/\//.test(url))) return own;
  } catch {
    // the usual ones
  }
  return HELPERS;
}

/** The code needs the lock of the browser, which only works on safe pages. */
export const canUseCodes = () => typeof crypto !== 'undefined' && Boolean(crypto.subtle);

/** The place where friends with the same code find each other. */
export class Lobby {
  private readonly lines: Helper[];
  private readonly heard: string[] = [];
  private isClosed = false;

  static async open(code: string, events: { onMessage: (message: LobbyMessage) => void; onChange: () => void }): Promise<Lobby> {
    return new Lobby(await keysOf(code), events);
  }
  private constructor(
    private readonly keys: RoomKeys,
    private readonly events: { onMessage: (message: LobbyMessage) => void; onChange: () => void }
  ) {
    this.lines = helpers().map(
      (url) => new Helper(url, keys.topic, { onMessage: (content) => void this.read(content), onChange: () => !this.isClosed && events.onChange() })
    );
  }

  get isReady(): boolean {
    return this.lines.some((line) => line.isReady);
  }

  send(message: LobbyMessage): void {
    const id = crypto.randomUUID();
    this.remember(id);
    void seal(this.keys.key, { id, ...message }).then((content) => this.lines.forEach((line) => line.publish(content)));
  }

  /** The same message comes back from every helper. */
  private remember(id: string): boolean {
    if (this.heard.includes(id)) return false;
    this.heard.push(id);
    if (this.heard.length > REMEMBERED) this.heard.splice(0, REMEMBERED / 3);
    return true;
  }
  private async read(content: Uint8Array<ArrayBuffer>): Promise<void> {
    const raw = (await unseal(this.keys.key, content)) as (Record<string, unknown> & { id?: unknown; say?: unknown }) | null;
    if (this.isClosed || !raw || typeof raw.id !== 'string' || typeof raw.say !== 'string' || !this.remember(raw.id)) return;
    const { say, from, to, sdp, name, mail } = raw;
    const isText = (...values: unknown[]) => values.every((value) => typeof value === 'string' && value.length < 30_000);
    if (say === 'knock' && isText(from)) this.events.onMessage({ say, from: from as string, name: String(name ?? '') });
    else if (say === 'offer' && isText(to, sdp)) this.events.onMessage({ say, to: to as string, sdp: sdp as string });
    else if (say === 'answer' && isText(from, sdp)) this.events.onMessage({ say, from: from as string, sdp: sdp as string });
    else if ((say === 'helper' || say === 'full') && isText(to)) this.events.onMessage({ say, to: to as string });
    else if (say === 'mail' && isText(from, to) && Array.isArray(mail)) this.events.onMessage({ say, from: from as string, to: to as string, mail });
  }

  close(): void {
    this.isClosed = true;
    // The last words are still being scrambled
    window.setTimeout(() => this.lines.forEach((line) => line.close()), 400);
  }
}
