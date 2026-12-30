import type { InkPoint, PaintAction } from '../lib/pauseCanvas';
import { Board, type InkMessage } from './Board';
import { newCode } from './code';
import { readLetter, writeLetter } from './invite';
import { DirectLink, HelperLink, type Link } from './links';
import { canUseCodes, Lobby, type LobbyMessage } from './Lobby';
import { FollowingPlayback, LeadingPlayback, type SharedPlayback } from './playback';
import { HostClock, positionAt } from './sync';
import { cleanChat, cleanName, LANGUAGE, type Lecture, type Member, type Message, type Mode, MOST_MEMBERS, type PlayState } from './wire';
import { formatTime } from '../utils/format';

/*
 * A room. The host is in the middle, and every guest is connected to him alone. So there is one truth about where the lecture is,
 * and the devices of the guests never see each other's addresses.
 */

export type Phase =
  /** The host waits for a helper, and a guest looks for the host. */
  | 'opening'
  | 'open'
  /** The connection was lost, and the guest knocks again. */
  | 'back'
  | 'over';

export interface ChatLine {
  id: string;
  name: string;
  color: number;
  text: string;
  isMine: boolean;
  /** Something that happened: "Asha is here". */
  isNews?: boolean;
}
export interface Flying {
  id: string;
  sign: string;
  name: string;
}
export interface RoomView {
  phase: Phase;
  /** Why it is over. */
  why: string | null;
  isHost: boolean;
  code: string | null;
  /** Friends can find each other by the code. */
  isHelperReady: boolean;
  /** Nobody has answered for a while. */
  isQuiet: boolean;
  me: string;
  members: Member[];
  mode: Mode;
  lecture: Lecture | null;
  chat: ChatLine[];
  flying: Flying[];
  /** The browser wants a tap before the video may start. */
  isBlocked: boolean;
  /** The video of the host is still loading, and all wait for it. */
  isLoading: boolean;
  /** The lecture on this device that a guest says is the right one, though it has another name. */
  taken: string | null;
  /** What a friend has to be sent when there is no helper: the invite of the host, or the answer of a guest. */
  letter: string | null;
}

const HOST = 'host';
const MOST_LINES = 200;
const FLY_MS = 3200;
const KNOCK_MS = 3000;
const OFFER_AGAIN_MS = 7000;
/** So long two devices try to reach each other before they go through the helper. */
const DIRECT_MS = 10_000;
const QUIET_MS = 14_000;
const PING_MS = 5000;
const FIRST_PINGS = [0, 150, 350, 700, 1200, 2000];
const TELL_MEMBERS_MS = 900;
const HELLO_MS = 12_000;
/** So long a guest waits for a host who has loaded his page again, or who has no internet for a moment. */
const BACK_MS = 90_000;

/** What somebody has done, in a few words. Null when nobody has done anything. */
export function whatHappened(old: PlayState | null, now: PlayState, duration: number): string | null {
  if (!old || old.isLoading || now.isLoading) return null;
  if (old.playing !== now.playing) {
    if (now.playing) return 'Play';
    return duration > 0 && now.position > duration - 1 ? null : 'Pause';
  }
  if (Math.abs(positionAt(old, now.at) - now.position) > 1.5) return `Go to ${formatTime(now.position)}`;
  // Smart Adaptive changes the speed all the time. Nobody has pressed anything then
  const isChosen = (rate: number) => Math.abs(rate * 4 - Math.round(rate * 4)) < 0.004;
  return Math.abs(old.rate - now.rate) > 0.004 && isChosen(old.rate) && isChosen(now.rate) ? `Speed ${now.rate}×` : null;
}

const nameLess = () => Math.random().toString(36).slice(2, 12);

/** What the host and the guests have in common. The view is made new with every change, as React wants it. */
export abstract class Room {
  readonly board = new Board((message, isQuick) => this.sendInk(message, isQuick));
  abstract readonly playback: SharedPlayback;
  /** Short messages over the player. */
  say: (text: string) => void = () => {};
  protected view: RoomView;
  protected lobby: Lobby | null = null;
  protected isOver = false;
  private readonly listeners = new Set<() => void>();
  private readonly timers = new Set<number>();

  constructor(
    readonly name: string,
    start: Pick<RoomView, 'isHost' | 'code' | 'me'>
  ) {
    this.view = {
      phase: 'opening',
      why: null,
      isHelperReady: false,
      isQuiet: false,
      members: [],
      mode: 'host',
      lecture: null,
      chat: [],
      flying: [],
      isBlocked: false,
      isLoading: false,
      taken: null,
      letter: null,
      ...start,
    };
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  readonly getView = (): RoomView => this.view;
  protected set(patch: Partial<RoomView>): void {
    this.view = { ...this.view, ...patch };
    this.listeners.forEach((listener) => listener());
  }
  protected later(run: () => void, ms: number): number {
    const timer = window.setTimeout(() => {
      this.timers.delete(timer);
      if (!this.isOver) run();
    }, ms);
    this.timers.add(timer);
    return timer;
  }

  protected async openLobby(code: string): Promise<void> {
    if (!canUseCodes()) return;
    const lobby = await Lobby.open(code, {
      onMessage: (message) => !this.isOver && this.onLobby(message),
      onChange: () => {
        this.set({ isHelperReady: lobby.isReady });
        this.onHelper(lobby.isReady);
      },
    });
    if (this.isOver) lobby.close();
    else this.lobby = lobby;
  }
  protected abstract onLobby(message: LobbyMessage): void;
  protected onHelper(_isReady: boolean): void {}

  memberOf(id: string): Member | undefined {
    return this.view.members.find((member) => member.id === id);
  }
  protected addLine(from: string, text: string, isNews = false): void {
    const { name = 'Friend', color = 0 } = this.memberOf(from) ?? {};
    const line: ChatLine = { id: nameLess(), name, color, text, isMine: from === this.view.me, ...(isNews ? { isNews } : {}) };
    this.set({ chat: [...this.view.chat, line].slice(-MOST_LINES) });
  }
  protected fly(from: string, sign: string): void {
    const one = { id: nameLess(), sign, name: this.memberOf(from)?.name ?? '' };
    this.set({ flying: [...this.view.flying.slice(-20), one] });
    this.later(() => this.set({ flying: this.view.flying.filter(({ id }) => id !== one.id) }), FLY_MS);
  }

  /** To everybody else. */
  protected abstract send(message: Message, isQuick?: boolean): void;
  private sendInk(message: InkMessage, isQuick: boolean): void {
    if (this.view.phase === 'open') this.send({ ...message, from: this.view.me }, isQuick);
  }

  chat(text: string): void {
    const words = cleanChat(text);
    if (!words) return;
    this.addLine(this.view.me, words);
    this.send({ t: 'chat', from: this.view.me, id: nameLess(), text: words });
  }
  react(sign: string): void {
    this.fly(this.view.me, sign);
    this.send({ t: 'react', from: this.view.me, sign });
  }

  protected finish(why: string | null): void {
    if (this.isOver) return;
    this.isOver = true;
    this.timers.forEach((timer) => window.clearTimeout(timer));
    this.playback.close();
    this.board.close();
    this.lobby?.close();
    this.set({ phase: 'over', why, isBlocked: false, isLoading: false, flying: [], letter: null });
  }
  abstract leave(): void;
  /** The page closes, or is loaded again. */
  abstract pageCloses(): void;
}

const isSameLecture = (a: Lecture | null, b: Lecture | null) => a?.kind === b?.kind && a?.key === b?.key && a?.title === b?.title;

/* ---------- The host ---------- */

interface Guest {
  link: Link;
  /** Null until he has said his name. */
  member: Member | null;
  since: number;
}

export class HostRoom extends Room {
  readonly playback = new LeadingPlayback({
    tell: (state) => {
      this.send({ t: 'state', state });
      if (state.playing) this.board.clear();
    },
    onMuted: () => this.tellMembers(true),
    onGranted: (what, value, by) => {
      const words = { play: 'Play', pause: 'Pause', seek: `Go to ${formatTime(value)}`, speed: `Speed ${value}×`, hold: value > 0 ? 'Speed 2×' : '' }[
        what
      ];
      if (words) this.say(`${this.memberOf(by)?.name ?? 'A friend'}: ${words}`);
    },
  });
  private readonly guests = new Map<string, Guest>();
  private readonly doors = new Map<string, { link: DirectLink; offer: string; at: number; isLetter?: boolean }>();
  private readonly unwanted = new Set<string>();
  private membersTimer = 0;

  constructor(name: string, code = newCode()) {
    super(cleanName(name), { isHost: true, code: canUseCodes() ? code : null, me: HOST });
    this.set({ phase: 'open', members: [this.self()] });
    if (this.view.code) void this.openLobby(this.view.code);
  }
  private self(): Member {
    const { isMuted } = this.playback;
    return { id: HOST, name: this.name, color: 0, isHost: true, isDirect: true, state: 'watching', drift: 0, isMuted, isOther: false };
  }

  protected send(message: Message, isQuick = false): void {
    for (const { link, member } of this.guests.values()) if (member) link.send(message, isQuick);
  }
  private sendOthers(than: string, message: Message, isQuick = false): void {
    for (const [id, { link, member }] of this.guests) if (member && id !== than) link.send(message, isQuick);
  }

  /* ---------- Letting somebody in ---------- */

  private get isFull(): boolean {
    return this.guests.size + 1 >= MOST_MEMBERS;
  }
  protected onLobby(message: LobbyMessage): void {
    if (message.say === 'knock') void this.onKnock(message.from);
    else if (message.say === 'answer')
      void this.doors
        .get(message.from)
        ?.link.accept(message.sdp)
        .catch(() => {});
    else if (message.say === 'mail' && message.to === HOST) {
      const link = this.guests.get(message.from)?.link;
      if (link instanceof HelperLink) link.receive(message.mail);
    }
  }
  private async onKnock(id: string): Promise<void> {
    if (this.unwanted.has(id)) return;
    const guest = this.guests.get(id);
    if (guest) {
      // A knock that was late on its way. Later ones mean that he has lost us
      if (performance.now() - guest.since < OFFER_AGAIN_MS) return;
      this.gone(id, false);
    }
    const door = this.doors.get(id);
    if (door && performance.now() - door.at < OFFER_AGAIN_MS) {
      if (door.offer) this.lobby?.send({ say: 'offer', to: id, sdp: door.offer });
      return;
    }
    if (this.isFull) {
      this.lobby?.send({ say: 'full', to: id });
      return;
    }
    const offer = await this.openDoor(id);
    if (offer) this.lobby?.send({ say: 'offer', to: id, sdp: offer });
    this.later(() => {
      if (!this.doors.has(id)) return;
      this.closeDoor(id);
      this.lobby?.send({ say: 'helper', to: id });
      this.enter(id, new HelperLink((mail) => this.lobby?.send({ say: 'mail', from: HOST, to: id, mail })));
    }, DIRECT_MS);
  }
  private closeDoor(id: string): void {
    this.doors.get(id)?.link.close();
    this.doors.delete(id);
  }
  /** Returns what the guest needs to come in. */
  private async openDoor(id: string, isLetter = false): Promise<string | null> {
    this.closeDoor(id);
    const door = { link: new DirectLink(), offer: '', at: performance.now(), isLetter };
    this.doors.set(id, door);
    door.link.onOpen = () => {
      this.doors.delete(id);
      if (isLetter) this.set({ letter: null });
      this.enter(id, door.link);
    };
    try {
      door.offer = await door.link.offer();
      return this.doors.get(id) === door ? door.offer : null;
    } catch {
      this.closeDoor(id);
      return null;
    }
  }

  /** An invite as a text, for when no helper can be reached. */
  async writeInvite(): Promise<void> {
    for (const [id, { isLetter }] of this.doors) if (isLetter) this.closeDoor(id);
    const id = nameLess();
    const sdp = await this.openDoor(id, true);
    if (sdp && !this.isOver) this.set({ letter: await writeLetter({ kind: 'invite', id, name: this.name, sdp }) });
  }
  /** The answer that the friend has sent back. Returns a problem, or null. */
  async takeAnswer(pasted: string): Promise<string | null> {
    const letter = await readLetter(pasted);
    if (!letter) return 'This is not an answer to an invite. Copy all of it.';
    if (letter.kind === 'invite') return 'This is an invite, not the answer to it.';
    const door = this.doors.get(letter.id);
    if (!door) return 'This answer belongs to an older invite. Send your friend the new one.';
    try {
      await door.link.accept(letter.sdp);
      return null;
    } catch {
      return 'This answer cannot be used. Send your friend a new invite.';
    }
  }

  private enter(id: string, link: Link): void {
    const guest: Guest = { link, member: null, since: performance.now() };
    this.guests.set(id, guest);
    link.onMessage = (message) => this.guests.get(id) === guest && this.receive(id, guest, message);
    link.onLost = () => this.guests.get(id) === guest && this.gone(id);
    // Whoever says nothing does not take a place
    this.later(() => this.guests.get(id) === guest && !guest.member && this.gone(id), HELLO_MS);
  }
  private gone(id: string, isNews = true): void {
    const guest = this.guests.get(id);
    if (!guest) return;
    guest.link.close();
    this.guests.delete(id);
    if (guest.member && isNews) this.addLine(id, `${guest.member.name} has left`, true);
    this.playback.release(id);
    this.board.forget(id);
    this.tellMembers(true);
  }
  remove(id: string): void {
    const guest = this.guests.get(id);
    if (!guest) return;
    this.unwanted.add(id);
    guest.link.send({ t: 'no', why: 'removed' });
    this.later(() => this.gone(id), 150);
  }

  /* ---------- Who is here ---------- */

  private tellMembers(isNow = false): void {
    const tell = () => {
      window.clearTimeout(this.membersTimer);
      this.membersTimer = 0;
      if (this.isOver) return;
      const members = [this.self(), ...[...this.guests.values()].map(({ member }) => member).filter((member) => member !== null)];
      this.set({ members });
      this.send({ t: 'members', members });
    };
    if (isNow) tell();
    else this.membersTimer ||= window.setTimeout(tell, TELL_MEMBERS_MS);
  }

  private receive(id: string, guest: Guest, message: Message): void {
    const { link, member } = guest;
    if (message.t === 'hello') {
      if (message.language !== LANGUAGE) {
        link.send({ t: 'no', why: 'version' });
        this.later(() => this.gone(id), 150);
        return;
      }
      if (member) return;
      const used = new Set([...this.guests.values()].map((other) => other.member?.color));
      const color = [1, 2, 3, 4, 5, 6, 7].find((one) => !used.has(one)) ?? 1;
      const status = { state: 'waiting', drift: 0, isMuted: false, isOther: false } as const;
      guest.member = { id, name: message.name, color, isHost: false, isDirect: link.isDirect, ...status };
      this.tellMembers(true);
      const { members, mode, lecture } = this.view;
      link.send({ t: 'room', you: id, members, mode, lecture, state: this.playback.state });
      const drawings: [string, PaintAction[]][] = [
        [HOST, this.board.whole()],
        ...[...this.board.friends].map(([from, ink]) => [from, ink.finished] as const).filter(([from]) => from !== id),
      ] as [string, PaintAction[]][];
      for (const [from, add] of drawings) if (add.length > 0) link.send({ t: 'ink', from, add, remove: [], isAll: true });
      this.addLine(id, `${message.name} is here`, true);
      return;
    }
    if (!member) return;
    switch (message.t) {
      case 'ping':
        link.send({ t: 'pong', a: message.a, b: performance.now() }, true);
        break;
      case 'status': {
        const { state, drift, isMuted, isOther } = message;
        const isSame = member.state === state && member.isMuted === isMuted && member.isOther === isOther;
        if (isSame && Math.abs(member.drift - drift) < 15) break;
        guest.member = { ...member, state, drift, isMuted, isOther };
        this.tellMembers(!isSame);
        break;
      }
      case 'wish':
        if (this.view.mode === 'all') this.playback.grant(message.what, message.value, message.position, id, message.id);
        break;
      case 'ink':
      case 'live':
      case 'cursor':
        // Somebody has paused alone, and draws for himself. The others see another picture
        if (this.playback.state?.playing) break;
        this.board.receive(id, message);
        this.sendOthers(
          id,
          { ...message, from: id },
          message.t === 'cursor' || (message.t === 'live' && message.live?.from === undefined && message.live !== null)
        );
        break;
      case 'chat':
        this.addLine(id, message.text);
        this.sendOthers(id, { ...message, from: id });
        break;
      case 'react':
        this.fly(id, message.sign);
        this.sendOthers(id, { ...message, from: id });
        break;
      case 'bye':
        this.gone(id);
        break;
    }
  }

  setMode(mode: Mode): void {
    this.set({ mode });
    this.send({ t: 'mode', mode });
  }
  /** The host has opened a lecture. Null: he is on another page. */
  setLecture(lecture: Lecture | null): void {
    const old = this.view.lecture;
    const isSame = isSameLecture(old, lecture);
    if (isSame && old?.size === lecture?.size && Math.abs((old?.duration ?? 0) - (lecture?.duration ?? 0)) < 0.5) return;
    this.set({ lecture });
    if (!isSame) {
      this.playback.forget();
      this.board.clear();
    }
    this.send({ t: 'lecture', lecture });
  }

  leave(): void {
    this.send({ t: 'bye' });
    window.clearTimeout(this.membersTimer);
    const links = [...this.guests.values()].map(({ link }) => link);
    this.doors.forEach(({ link }) => link.close());
    this.finish(null);
    // The last words still have to arrive
    window.setTimeout(() => links.forEach((link) => link.close()), 300);
  }
  pageCloses(): void {
    this.send({ t: 'away' });
  }
}

/* ---------- A guest ---------- */

export class GuestRoom extends Room {
  private readonly clock = new HostClock();
  readonly playback = new FollowingPlayback({
    hostNow: () => this.clock.at(performance.now()),
    mayControl: () => this.view.mode === 'all',
    hostName: () => this.memberOf(HOST)?.name ?? 'The host',
    wish: (id, what, value, position) => this.send({ t: 'wish', id, what, value, position }),
    tell: (status) => this.send({ t: 'status', ...status }),
    say: (text) => this.say(text),
    onBlocked: (isBlocked) => this.set({ isBlocked }),
  });
  private link: Link | null = null;
  private state: PlayState | null = null;
  /** A connection that is being made, and the offer it answers. */
  private trying: { link: DirectLink; offer: string; answer: string } | null = null;
  private knocking = 0;
  private pinging = 0;
  private quiet = 0;
  private lostAt = 0;

  constructor(name: string, code: string | null, id = nameLess()) {
    super(cleanName(name), { isHost: false, code, me: id });
    if (code) {
      void this.openLobby(code);
      this.knock();
    }
  }

  protected send(message: Message, isQuick = false): void {
    this.link?.send(message, isQuick);
  }

  /* ---------- Coming in ---------- */

  private knock(): void {
    window.clearInterval(this.knocking);
    const knock = () => {
      if (this.view.phase === 'back' && performance.now() - this.lostAt > BACK_MS) {
        this.finish(`${this.memberOf(HOST)?.name ?? 'The host'} is not there any more.`);
        return;
      }
      if (!this.link && !this.trying) this.lobby?.send({ say: 'knock', from: this.view.me, name: this.name });
    };
    knock();
    this.knocking = window.setInterval(knock, KNOCK_MS);
    window.clearTimeout(this.quiet);
    this.quiet = this.later(() => !this.link && this.set({ isQuiet: true }), QUIET_MS);
  }
  protected onHelper(isReady: boolean): void {
    if (isReady && !this.link && !this.trying) this.knock();
  }
  protected onLobby(message: LobbyMessage): void {
    if (!('to' in message) || message.to !== this.view.me) return;
    if (message.say === 'offer') void this.answer(message.sdp);
    else if (message.say === 'full') this.finish('The room is full. Eight people are in it already.');
    else if (message.say === 'helper') {
      this.stopTrying();
      this.enter(new HelperLink((mail) => this.lobby?.send({ say: 'mail', from: this.view.me, to: HOST, mail })));
    } else if (message.say === 'mail' && this.link instanceof HelperLink) this.link.receive(message.mail);
  }
  private stopTrying(): void {
    this.trying?.link.close();
    this.trying = null;
  }
  private async answer(offer: string): Promise<void> {
    if (this.link) return;
    if (this.trying?.offer === offer) {
      if (this.trying.answer) this.lobby?.send({ say: 'answer', from: this.view.me, sdp: this.trying.answer });
      return;
    }
    const answer = await this.tryOffer(offer);
    if (answer) this.lobby?.send({ say: 'answer', from: this.view.me, sdp: answer });
  }
  private async tryOffer(offer: string): Promise<string | null> {
    this.stopTrying();
    const trying = { link: new DirectLink(), offer, answer: '' };
    this.trying = trying;
    trying.link.onOpen = () => {
      if (this.trying === trying) this.trying = null;
      this.enter(trying.link);
    };
    trying.link.onLost = () => this.trying === trying && this.stopTrying();
    try {
      trying.answer = await trying.link.answer(offer);
      return this.trying === trying ? trying.answer : null;
    } catch {
      if (this.trying === trying) this.stopTrying();
      return null;
    }
  }

  /** Somebody has sent an invite as a text. The answer to it stands in the view then. Returns a problem, or null. */
  async takeInvite(pasted: string): Promise<string | null> {
    const letter = await readLetter(pasted);
    if (!letter) return 'This is not an invite. Copy all of it.';
    if (letter.kind === 'answer') return 'This is an answer. Your friend has to paste it.';
    const sdp = await this.tryOffer(letter.sdp);
    if (!sdp) return 'This invite cannot be used any more. Ask for a new one.';
    this.set({ letter: await writeLetter({ kind: 'answer', id: letter.id, name: this.name, sdp }) });
    return null;
  }

  private enter(link: Link): void {
    if (this.isOver) {
      link.close();
      return;
    }
    this.link?.close();
    this.link = link;
    window.clearInterval(this.knocking);
    window.clearTimeout(this.quiet);
    this.set({ letter: null, isQuiet: false });
    link.onMessage = (message) => this.link === link && this.receive(message);
    link.onLost = () => this.link === link && this.lost();
    link.send({ t: 'hello', name: this.name, language: LANGUAGE });
    this.clock.forget();
    const ping = () => this.link === link && link.send({ t: 'ping', a: performance.now() }, true);
    FIRST_PINGS.forEach((ms) => this.later(ping, ms));
    window.clearInterval(this.pinging);
    this.pinging = window.setInterval(ping, PING_MS);
  }
  private lost(): void {
    this.link = null;
    window.clearInterval(this.pinging);
    [...this.board.friends.keys()].forEach((id) => this.board.forget(id));
    this.state = null;
    this.playback.setState(null);
    if (!this.view.code) {
      this.finish('The connection is gone. Ask your friend for a new invite.');
      return;
    }
    if (this.view.phase !== 'back') this.lostAt = performance.now();
    this.set({ phase: 'back', isBlocked: false, isLoading: false });
    this.knock();
  }

  /* ---------- In the room ---------- */

  private receive(message: Message): void {
    switch (message.t) {
      case 'room': {
        const { members, mode, lecture, state } = message;
        const isKnown = isSameLecture(this.view.lecture, lecture);
        this.state = state;
        this.set({ phase: 'open', members, mode, lecture, isLoading: state?.isLoading ?? false, ...(isKnown ? {} : { taken: null }) });
        this.playback.setState(state);
        break;
      }
      case 'members': {
        const ids = new Set(message.members.map(({ id }) => id));
        const { members: old, phase, me } = this.view;
        this.set({ members: message.members });
        if (phase !== 'open') break;
        for (const { id, name } of old) if (!ids.has(id)) this.addLine(id, `${name} has left`, true);
        for (const { id, name } of message.members)
          if (id !== me && !old.some((member) => member.id === id)) this.addLine(id, `${name} is here`, true);
        for (const id of [...this.board.friends.keys()]) if (!ids.has(id)) this.board.forget(id);
        break;
      }
      case 'mode':
        this.set({ mode: message.mode });
        this.say(
          message.mode === 'all' ? 'Now everybody can play, pause and jump' : `Now only ${this.memberOf(HOST)?.name ?? 'the host'} plays and pauses`
        );
        break;
      case 'lecture': {
        const isKnown = isSameLecture(this.view.lecture, message.lecture);
        this.set({ lecture: message.lecture, ...(isKnown ? {} : { taken: null, isLoading: false }) });
        // Only its length has become known
        if (isKnown) break;
        this.state = null;
        this.playback.setState(null);
        this.board.clear();
        break;
      }
      case 'state': {
        const { state } = message;
        const { me, lecture, isLoading } = this.view;
        const words = whatHappened(this.state, state, lecture?.duration ?? 0);
        this.state = state;
        if (words && state.by !== me) this.say(`${this.memberOf(state.by || HOST)?.name ?? 'A friend'}: ${words}`);
        if (isLoading !== Boolean(state.isLoading)) this.set({ isLoading: Boolean(state.isLoading) });
        // First the player: with the first second of playing, the drawings of this pause are saved
        this.playback.setState(state);
        if (state.playing) this.board.clear();
        break;
      }
      case 'pong':
        this.clock.add(message.a, message.b, performance.now());
        break;
      case 'ink':
      case 'live':
      case 'cursor':
        if (message.from !== this.view.me && !this.state?.playing) this.board.receive(message.from, message);
        break;
      case 'chat':
        this.addLine(message.from, message.text);
        break;
      case 'react':
        this.fly(message.from, message.sign);
        break;
      case 'bye':
        this.finish(`${this.memberOf(HOST)?.name ?? 'The host'} has closed the room.`);
        break;
      case 'away': {
        const { link } = this;
        this.lost();
        link?.close();
        break;
      }
      case 'no':
        this.finish(
          {
            full: 'The room is full. Eight people are in it already.',
            version: 'You two have different versions of the app. Load the page again on both devices.',
            removed: 'You are not in this room any more.',
          }[message.why]
        );
        break;
    }
  }

  /** The student wants to join in after the browser has stopped the video. */
  tap(): void {
    this.playback.play();
  }
  /** "This is the same lecture", though the name is another one. */
  take(videoId: string): void {
    this.set({ taken: videoId });
  }

  protected finish(why: string | null): void {
    window.clearInterval(this.knocking);
    window.clearInterval(this.pinging);
    this.stopTrying();
    super.finish(why);
    this.link?.close();
    this.link = null;
  }
  leave(): void {
    this.send({ t: 'bye' });
    const { link } = this;
    this.link = null;
    this.finish(null);
    window.setTimeout(() => link?.close(), 300);
  }
  pageCloses(): void {
    this.send({ t: 'bye' });
  }
}

export type AnyRoom = HostRoom | GuestRoom;
export type { InkPoint };
