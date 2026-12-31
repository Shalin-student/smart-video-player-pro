import { correct, positionAt, type Reins } from './sync';
import type { MemberState, PlayState, Status, Wish } from './wire';

/** The player on this device, as the room sees it. */
export interface PlayerPort {
  /** A lecture is loaded and can be controlled. */
  isReady(): boolean;
  isPlaying(): boolean;
  /** It stands at the end of the lecture. */
  isAtEnd(): boolean;
  getTime(): number;
  play(): void;
  pause(): void;
  seek(time: number): void;
  reins(): Reins;
  isMuted(): boolean;
  /** The speed that the student wants, without the room. */
  getSpeed(): number;
  /** The speed of the room goes over everything else. Null: the own speed again. */
  setRoomSpeed(rate: number | null): void;
  /** As if the student had chosen it. */
  pickSpeed(rate: number): void;
  hold(on: boolean): void;
}

/** What the buttons of the player do in a room. */
export interface SharedPlayback {
  readonly play: () => void;
  readonly pause: () => void;
  readonly seek: (time: number) => void;
  /** True: the room takes care of it, and the player does nothing itself. */
  readonly pickSpeed: (rate: number) => boolean;
  readonly hold: (on: boolean) => boolean;
  /** Something has changed in the player. */
  readonly touch: () => void;
  attach(port: PlayerPort): void;
  detach(port: PlayerPort): void;
  close(): void;
}

const LOOK_MS = 200;
/** The host says again and again where he is, because no two clocks run the same. */
const REPEAT_MS = 4000;
const STALLED_MS = 600;

export interface LeadEvents {
  tell: (state: PlayState) => void;
  /** The host has switched his sound off or on. */
  onMuted: () => void;
  /** Something that a guest wanted has been done. */
  onGranted: (what: Wish, value: number, by: string) => void;
}

/** The player of the host leads. All others follow it. */
export class LeadingPlayback implements SharedPlayback {
  state: PlayState | null = null;
  isMuted = false;
  private port: PlayerPort | null = null;
  private readonly timer = window.setInterval(() => this.look(), LOOK_MS);
  private last = { time: -1, at: 0 };
  private by = '';
  private wish: string | undefined;
  private nr = 0;
  private holder: string | null = null;

  constructor(private readonly events: LeadEvents) {}

  attach(port: PlayerPort): void {
    this.port = port;
    this.look();
  }
  detach(port: PlayerPort): void {
    if (this.port === port) this.port = null;
  }
  close(): void {
    window.clearInterval(this.timer);
  }

  readonly play = (): void => this.act((port) => port.play());
  readonly pause = (): void => this.act((port) => port.pause());
  readonly seek = (time: number): void => this.act((port) => port.seek(time));
  private act(run: (port: PlayerPort) => void): void {
    this.by = '';
    this.wish = undefined;
    if (!this.port) return;
    run(this.port);
    this.look();
  }
  readonly pickSpeed = (): boolean => {
    this.by = '';
    this.wish = undefined;
    return false;
  };
  readonly hold = (): boolean => false;
  readonly touch = (): void => this.look();

  /** A guest has pressed something. The host does it, and so all others do. */
  grant(what: Wish, value: number, position: number, by: string, wish: string): void {
    const { port } = this;
    if (!port?.isReady()) return;
    if (what === 'speed') port.pickSpeed(value);
    else if (what === 'hold') {
      this.holder = value > 0 ? by : null;
      port.hold(value > 0);
    } else {
      if (what === 'pause') port.pause();
      // Everybody sees the picture that the guest saw when he pressed
      if (what !== 'play' || Math.abs(port.getTime() - position) > 0.35) port.seek(position);
      if (what === 'play') port.play();
    }
    this.by = by;
    this.wish = wish;
    this.look(true);
    this.events.onGranted(what, what === 'seek' ? position : value, by);
  }

  /** Somebody has left. If he held the video at double speed, nobody would let go of it any more. */
  release(by: string): void {
    if (this.holder !== by) return;
    this.holder = null;
    this.port?.hold(false);
    this.look();
  }

  private look(isWish = false): void {
    const { port, state } = this;
    if (!port) return;
    if (port.isMuted() !== this.isMuted) {
      this.isMuted = !this.isMuted;
      this.events.onMuted();
    }
    if (!port.isReady()) return;
    const now = performance.now();
    const time = port.getTime();
    if (time !== this.last.time) this.last = { time, at: now };
    // It says that it plays, but the picture stands: the others wait too
    const isLoading = port.isPlaying() && now - this.last.at >= STALLED_MS;
    const playing = port.isPlaying() && !isLoading;
    const rate = port.getSpeed();
    // A video needs a moment to run evenly after its start, and YouTube only tells its time roughly
    const tolerance = !playing ? 0.015 : port.reins() === 'rough' ? 0.15 : 0.03;
    const isSame =
      state !== null &&
      state.playing === playing &&
      Boolean(state.isLoading) === isLoading &&
      Math.abs(state.rate - rate) < 0.004 &&
      Math.abs(positionAt(state, now) - time) < tolerance &&
      !(playing && now - state.at > REPEAT_MS);
    if (isSame && !isWish) return;
    this.state = {
      nr: ++this.nr,
      playing,
      position: Math.round(time * 1000) / 1000,
      at: now,
      rate,
      by: this.by,
      ...(this.wish ? { wish: this.wish } : {}),
      ...(isLoading ? { isLoading } : {}),
    };
    this.events.tell(this.state);
  }
  /** Another lecture begins. */
  forget(): void {
    this.state = null;
    this.by = '';
    this.wish = undefined;
    this.last = { time: -1, at: performance.now() };
  }
}

/** A wish needs a moment to the host and back. So long this player goes on alone. */
const ANSWER_MS = 1500;
/** A jump takes a moment. The lecture runs on meanwhile. */
const LEAD_S = 0.1;
const LONGEST_LEAD_S = 1;
/** So long after a jump, a player runs evenly again. */
const SETTLED_MS = 1500;
/** With Smart Adaptive, the speed of the host fades. A player that does not like changes waits until it stays the same. */
const STEADY_MS = 1000;
const TELL_MS = 2000;
const START_MS = 1500;

export interface FollowEvents {
  /** The time on the clock of the host. */
  hostNow: () => number;
  mayControl: () => boolean;
  hostName: () => string;
  wish: (id: string, what: Wish, value: number, position: number) => void;
  /** How this player is doing, now and then. */
  tell: (status: Status) => void;
  say: (text: string) => void;
  /** The browser does not let the video start without a tap. */
  onBlocked: (isBlocked: boolean) => void;
}

/** The player of a guest. It does what the host does, at the same second. */
export class FollowingPlayback implements SharedPlayback {
  private state: PlayState | null = null;
  private port: PlayerPort | null = null;
  private readonly timer = window.setInterval(() => this.follow(), LOOK_MS);
  private wish: { id: string; until: number } | null = null;
  /** The student has paused only for himself. */
  private isApart = false;
  private isRightLecture = true;
  private isOther = false;
  /** How often the player was sent to the place of a pause. YouTube never stands exactly there. */
  private placed = { nr: -1, times: 0 };
  private nudge = 1;
  private jumpedAt = -Infinity;
  /** In Safari, a jump takes longer on some devices than on others. After each one, this gets closer to the truth. */
  private lead = LEAD_S;
  private isLeadChecked = true;
  private steady = { rate: 1, asked: 1, since: -Infinity };
  /** When this class started the player. A pause that comes later was made by somebody else. */
  private startedAt = -Infinity;
  private wasPlaying = false;
  private isBlocked = false;
  private told: Status & { at: number } = { state: 'waiting', drift: 0, isMuted: false, isOther: false, at: -Infinity };
  private drift = 0;

  constructor(private readonly events: FollowEvents) {}

  attach(port: PlayerPort): void {
    this.port = port;
    this.wasPlaying = false;
    this.follow();
  }
  detach(port: PlayerPort): void {
    if (this.port !== port) return;
    port.setRoomSpeed(null);
    this.port = null;
  }
  close(): void {
    window.clearInterval(this.timer);
    this.port?.setRoomSpeed(null);
  }

  setState(state: PlayState | null): void {
    // Messages can overtake each other on their way
    if (state && this.state && state.nr < this.state.nr) return;
    this.state = state;
    if (this.wish && state?.wish === this.wish.id) this.wish = null;
    this.follow();
  }
  /** Is the lecture of the host open here? `isOther`: it is, but as a file with another length. */
  setLecture(isRight: boolean, isOther = false): void {
    this.isOther = isOther;
    if (isRight === this.isRightLecture) return;
    this.isRightLecture = isRight;
    this.isApart = false;
    if (!isRight) this.port?.setRoomSpeed(null);
    this.follow();
  }

  private ask(what: Wish, value: number, position: number): void {
    const id = Math.random().toString(36).slice(2, 10);
    this.wish = { id, until: performance.now() + ANSWER_MS };
    this.events.wish(id, what, value, position);
  }
  private get isInRoom(): boolean {
    return this.isRightLecture && this.state !== null;
  }

  readonly play = (): void => {
    const { port } = this;
    if (!port) return;
    if (!this.isInRoom) port.play();
    else if (this.events.mayControl()) {
      this.isApart = false;
      port.play();
      this.startedAt = performance.now();
      this.ask('play', 0, port.getTime());
    } else if (this.isApart || this.isBlocked) {
      this.isApart = false;
      this.jumpedAt = -Infinity;
      if (this.state!.playing) this.join();
      this.follow();
    } else if (!this.state!.playing) this.events.say(`Only ${this.events.hostName()} can play and pause`);
  };
  readonly pause = (): void => {
    const { port } = this;
    if (!port) return;
    port.pause();
    this.wasPlaying = false;
    if (!this.isInRoom) return;
    if (this.events.mayControl()) this.ask('pause', 0, port.getTime());
    else if (this.state!.playing) {
      this.isApart = true;
      this.events.say('Paused only for you. Play takes you back to the others');
      this.follow();
    }
  };
  readonly seek = (time: number): void => {
    const { port } = this;
    if (!port) return;
    if (!this.isInRoom || this.isApart) port.seek(time);
    else if (this.events.mayControl()) {
      port.seek(time);
      this.ask('seek', 0, time);
    } else this.events.say(`Only ${this.events.hostName()} can jump. Pause to look back on your own`);
  };
  readonly pickSpeed = (rate: number): boolean => {
    if (!this.isInRoom) return false;
    if (this.events.mayControl()) this.ask('speed', rate, 0);
    else this.events.say(`${this.events.hostName()} sets the speed for everybody`);
    return true;
  };
  readonly hold = (on: boolean): boolean => {
    if (!this.isInRoom) return false;
    if (this.events.mayControl()) this.ask('hold', on ? 1 : 0, 0);
    return true;
  };
  readonly touch = (): void => this.follow();

  /** Starts the player at the second of the room. */
  private join(): void {
    const { port, state } = this;
    if (!port || !state) return;
    this.steady = { rate: state.rate, asked: state.rate, since: performance.now() };
    port.setRoomSpeed(state.rate);
    this.jump(port, state);
    port.play();
    this.startedAt = this.jumpedAt;
    this.nudge = 1;
  }
  private jump(port: PlayerPort, state: PlayState): void {
    port.seek(positionAt(state, this.events.hostNow()) + this.lead * state.rate);
    this.jumpedAt = performance.now();
    this.isLeadChecked = false;
  }
  /** The speed of the host, but without its small steps where they would do harm. */
  private speedOf(state: PlayState, reins: Reins, now: number): number {
    const { steady } = this;
    if (state.rate !== steady.asked) this.steady = { ...steady, asked: state.rate, since: now };
    if (reins !== 'jumps' || now - this.steady.since > STEADY_MS) this.steady.rate = state.rate;
    return this.steady.rate;
  }
  private setBlocked(isBlocked: boolean): void {
    if (this.isBlocked === isBlocked) return;
    this.isBlocked = isBlocked;
    this.events.onBlocked(isBlocked);
  }

  private follow(): void {
    const { port, state } = this;
    const now = performance.now();
    if (!port?.isReady() || !state || !this.isRightLecture) {
      this.tell(this.isRightLecture ? 'waiting' : 'searching', now);
      return;
    }
    const isPlaying = port.isPlaying();
    const wasPlaying = this.wasPlaying;
    this.wasPlaying = isPlaying;
    if (this.isApart) {
      this.tell('apart', now);
      return;
    }
    if (this.wish && now < this.wish.until) return;
    this.wish = null;

    if (!state.playing) {
      if (isPlaying) port.pause();
      this.wasPlaying = false;
      this.setBlocked(false);
      port.setRoomSpeed(state.rate);
      this.nudge = 1;
      this.drift = port.getTime() - state.position;
      if (this.placed.nr !== state.nr) this.placed = { nr: state.nr, times: 0 };
      if (Math.abs(this.drift) > (port.reins() === 'rough' ? 0.3 : 0.03) && now - this.jumpedAt > 250 && this.placed.times < 4) {
        this.placed.times++;
        this.jumpedAt = now;
        port.seek(state.position);
      }
      this.tell('watching', now);
      return;
    }

    if (!isPlaying) {
      if (port.isAtEnd()) return;
      // Somebody pressed pause outside of this page: on the headphones, or in the small window of the browser
      if (wasPlaying && now - this.startedAt > 700) {
        this.pause();
        return;
      }
      if (now - this.startedAt > START_MS) {
        this.setBlocked(this.startedAt > -Infinity && now - this.startedAt < START_MS * 3);
        this.join();
      }
      this.tell('waiting', now);
      return;
    }
    this.setBlocked(false);
    this.drift = port.getTime() - positionAt(state, this.events.hostNow());
    const reins = port.reins();
    if (reins === 'jumps' && !this.isLeadChecked && now - this.jumpedAt > SETTLED_MS) {
      this.isLeadChecked = true;
      this.lead = Math.max(0, Math.min(LONGEST_LEAD_S, this.lead - this.drift / state.rate));
    }
    const rate = this.speedOf(state, reins, now);
    const { isJump, nudge } = correct(this.drift, this.nudge, reins, now - this.jumpedAt);
    // While the speed of the host fades, one jump at its end is enough
    const isFading = reins === 'jumps' && rate !== state.rate && Math.abs(this.drift) < LONGEST_LEAD_S;
    if (isJump && !isFading) this.jump(port, state);
    this.nudge = nudge;
    port.setRoomSpeed(Math.round(rate * nudge * 1000) / 1000);
    this.tell('watching', now);
  }

  private tell(state: MemberState, now: number): void {
    const { told, isOther } = this;
    const isMuted = this.port?.isMuted() ?? false;
    const drift = state === 'watching' ? Math.round(this.drift * 1000) : 0;
    const isSame = state === told.state && isMuted === told.isMuted && isOther === told.isOther;
    if (isSame && now - told.at < (Math.abs(drift - told.drift) > 25 ? TELL_MS / 5 : TELL_MS)) return;
    this.told = { state, isMuted, isOther, drift, at: now };
    const { at: _, ...status } = this.told;
    this.events.tell(status);
  }
}
