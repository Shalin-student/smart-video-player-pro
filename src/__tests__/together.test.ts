import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PaintAction } from '../lib/pauseCanvas';
import { applyInk, Board, inkBetween, type InkMessage } from '../together/Board';
import { keysOf, newCode, readCode, seal, showCode, unseal } from '../together/code';
import { readLetter, writeLetter } from '../together/invite';
import { findLecture, fitOf, lectureOf, lengthGap } from '../together/match';
import { connectPacket, PacketReader, publishPacket, subscribePacket } from '../together/mqtt';
import { FollowingPlayback, LeadingPlayback, type PlayerPort } from '../together/playback';
import { whatHappened } from '../together/Room';
import { correct, HostClock, positionAt } from '../together/sync';
import { type Lecture, type PlayState, readMessage, type Status } from '../together/wire';
import type { Playlist, VideoItem } from '../types/player';

beforeAll(() => void vi.stubGlobal('window', globalThis));
afterAll(() => void vi.unstubAllGlobals());

const line = (id: string, points = 3): PaintAction => ({
  id,
  kind: 'pen',
  color: '#ffe033',
  size: 6,
  points: Array.from({ length: points }, (_, i) => ({ x: i * 10, y: 5 })),
});

describe('the code of a room', () => {
  it('is short, and nobody mixes up its letters', () => {
    for (let i = 0; i < 50; i++) {
      const code = newCode();
      expect(code).toMatch(/^[A-Z2-9]{8}$/);
      expect(code).not.toMatch(/[O0I1LUV]/);
      expect(readCode(showCode(code))).toBe(code);
    }
  });
  it('is found in what people type and paste', () => {
    expect(readCode(' krtm 7429 ')).toBe('KRTM7429');
    expect(readCode('https://example.org/app/#join=KRTM-7429')).toBe('KRTM7429');
    expect(readCode('KRTM742')).toBeNull();
    expect(readCode('KRTM74290')).toBeNull();
    expect(readCode('KRTMO429')).toBeNull();
  });
  it('locks everything that goes through a helper', async () => {
    const [one, same, other] = await Promise.all([keysOf('KRTM7429'), keysOf('KRTM7429'), keysOf('KRTM7428')]);
    expect(one.topic).toBe(same.topic);
    expect(one.topic).not.toContain('KRTM');
    expect(other.topic).not.toBe(one.topic);
    const sealed = await seal(one.key, { say: 'knock', name: 'Asha' });
    expect(new TextDecoder().decode(sealed)).not.toContain('Asha');
    expect(await unseal(same.key, sealed)).toEqual({ say: 'knock', name: 'Asha' });
    expect(await unseal(other.key, sealed)).toBeNull();
    sealed[20] ^= 1;
    expect(await unseal(one.key, sealed)).toBeNull();
  });
});

describe('the language of the helpers', () => {
  it('writes packets as the standard wants them', () => {
    expect([...connectPacket('ab', 45)]).toEqual([0x10, 14, 0, 4, 77, 81, 84, 84, 4, 2, 0, 45, 0, 2, 97, 98]);
    expect([...subscribePacket('t')]).toEqual([0x82, 6, 0, 1, 0, 1, 116, 0]);
  });
  it('reads them in pieces, and several at once', () => {
    const content = new Uint8Array(300).map((_, i) => i % 251);
    const packets = [Uint8Array.of(0x20, 2, 0, 0), Uint8Array.of(0x90, 3, 0, 1, 0), publishPacket('svpp/x', content), Uint8Array.of(0xd0, 0)];
    const all = new Uint8Array(packets.flatMap((packet) => [...packet]));
    const reader = new PacketReader();
    const found = [...all].flatMap((byte) => reader.push(Uint8Array.of(byte)));
    expect(found.map(({ kind }) => kind)).toEqual(['connected', 'subscribed', 'message']);
    expect(found[2]).toMatchObject({ topic: 'svpp/x', content });
    expect(new PacketReader().push(all)).toHaveLength(3);
  });
});

describe('an invite as a text', () => {
  const sdp = `v=0\r\no=- 1 2 IN IP4 127.0.0.1\r\ns=-\r\na=extmap-allow-mixed\r\na=candidate:1 1 udp 2 192.168.0.4 50000 typ host\r\na=candidate:2 1 tcp 1 192.168.0.4 9 typ host tcptype active\r\n${'a=x:1\r\n'.repeat(20)}`;
  it('comes through a chat, also with other words around it', async () => {
    const text = await writeLetter({ kind: 'answer', id: 'abc', name: 'Ravi', sdp });
    const letter = await readLetter(`Here it is:\nanswer: ${text}\nSee you!`);
    expect(letter).toMatchObject({ kind: 'answer', id: 'abc', name: 'Ravi' });
    expect(letter!.sdp).toContain('typ host\r\n');
    // Only what is needed travels
    expect(letter!.sdp).not.toMatch(/extmap|tcptype/);
    expect(await readLetter(`https://example.org/#invite=${text}`)).toMatchObject({ id: 'abc' });
  });
  it('is not mixed up with anything else', async () => {
    expect(await readLetter('Hello, how are you?')).toBeNull();
    expect(await readLetter(`answer: z${'A'.repeat(200)}`)).toBeNull();
  });
});

describe('what comes from another device', () => {
  it('can never be more than a message', () => {
    for (const bad of [
      null,
      5,
      'x',
      [],
      {},
      { t: 'eval' },
      { t: 'state', state: { position: 'x' } },
      { t: 'react', sign: '<script>' },
      { t: 'chat', text: '  ' },
    ])
      expect(readMessage(bad)).toBeNull();
    expect(readMessage({ t: 'hello', name: `A\u202E\u0000${'x'.repeat(99)}`, language: 1 })).toEqual({
      t: 'hello',
      name: `A${'x'.repeat(23)}`,
      language: 1,
    });
    expect(readMessage({ t: 'lecture', lecture: { kind: 'link', key: 'javascript:alert(1)', title: 'x', duration: 1 } })).toEqual({
      t: 'lecture',
      lecture: null,
    });
    expect(readMessage({ t: 'state', state: { nr: 1, playing: true, position: 5, at: 9, rate: 99, by: '' } })).toMatchObject({ state: { rate: 4 } });
  });
  it('is only ink that the app can draw', () => {
    const ink = readMessage({
      t: 'ink',
      from: 'a',
      remove: ['x'],
      add: [
        line('1'),
        { ...line('2'), color: 'url(http://bad)', size: 1e9 },
        { ...line('3'), points: [{ x: 'NaN', y: Infinity }] },
        { id: '4', kind: 'image', dataUrl: 'https://bad.example/x.png', x: 0, y: 0, w: 1, h: 1 },
        { id: '5', kind: 'unknown' },
        'text',
      ],
    });
    expect(ink).toMatchObject({ t: 'ink', remove: ['x'] });
    const { add } = ink as Extract<InkMessage, { t: 'ink' }>;
    expect(add.map(({ id }) => id)).toEqual(['1', '2', '3']);
    expect(add[1]).toMatchObject({ color: '#ffe033', size: 400 });
    expect(add[2]).toMatchObject({ points: [{ x: 0, y: 0 }] });
  });
});

describe('the same second everywhere', () => {
  it('knows where the lecture is', () => {
    const state: PlayState = { nr: 1, playing: true, position: 10, at: 1000, rate: 2, by: '' };
    expect(positionAt(state, 3000)).toBe(14);
    expect(positionAt({ ...state, playing: false }, 3000)).toBe(10);
  });
  it('corrects small differences with the speed, and jumps only for large ones', () => {
    expect(correct(0.01, 1, 'fine', 9999)).toEqual({ isJump: false, nudge: 1 });
    expect(correct(0.1, 1, 'fine', 9999).nudge).toBeLessThan(1);
    expect(correct(-0.1, 1, 'fine', 9999).nudge).toBeGreaterThan(1);
    // It goes on until the difference is really gone, so the speed does not flicker
    expect(correct(0.02, 0.98, 'fine', 9999).nudge).toBeLessThan(1);
    expect(correct(3, 1, 'fine', 9999)).toEqual({ isJump: true, nudge: 1 });
    // Not again and again, when a slow device needs a moment for a jump
    expect(correct(3, 1, 'fine', 200).isJump).toBe(false);
    for (const drift of [-1.1, -0.4, 0.05, 0.3, 1.1]) expect(Math.abs(correct(drift, 1, 'fine', 0).nudge - 1)).toBeLessThanOrEqual(0.061);
    // YouTube only knows steps
    expect(correct(0.3, 1, 'rough', 9999)).toEqual({ isJump: false, nudge: 1 });
    // Safari stands still at every change of the speed, so it only jumps, and not too often
    expect(correct(0.1, 1, 'jumps', 9999)).toEqual({ isJump: false, nudge: 1 });
    expect(correct(0.3, 1, 'jumps', 9999)).toEqual({ isJump: true, nudge: 1 });
    expect(correct(0.3, 1, 'jumps', 2000)).toEqual({ isJump: false, nudge: 1 });
  });
  it('believes the quickest answer about the clock of the host', () => {
    const clock = new HostClock();
    expect(clock.at(50)).toBe(50);
    clock.add(0, 5000 + 200, 300); // slow on the way back
    clock.add(400, 5000 + 405, 410);
    clock.add(1000, 5000 + 1200, 1250);
    expect(clock.at(2000)).toBe(7000);
  });
  it('says what somebody did, but not what Smart Adaptive does', () => {
    const state: PlayState = { nr: 1, playing: true, position: 10, at: 0, rate: 1, by: '' };
    expect(whatHappened(null, state, 100)).toBeNull();
    expect(whatHappened(state, { ...state, playing: false, position: 11, at: 1000 }, 100)).toBe('Pause');
    expect(whatHappened(state, { ...state, playing: false, position: 99.6, at: 1000 }, 100)).toBeNull();
    expect(whatHappened(state, { ...state, position: 65, at: 1000 }, 100)).toBe('Go to 1:05');
    expect(whatHappened(state, { ...state, position: 11, at: 1000, rate: 1.5 }, 100)).toBe('Speed 1.5×');
    expect(whatHappened(state, { ...state, position: 11, at: 1000, rate: 1.37 }, 100)).toBeNull();
    expect(whatHappened(state, { ...state, playing: false, isLoading: true, position: 11, at: 1000 }, 100)).toBeNull();
  });
});

describe('the lecture of a friend in my library', () => {
  const video = (patch: Partial<VideoItem>): VideoItem => ({
    id: 'v',
    title: '01 Ratio',
    folder: '',
    sourceType: 'local',
    src: '',
    duration: 600,
    lastPosition: 0,
    completed: false,
    watchTime: 0,
    subtitleTracks: [],
    chapters: [],
    addedAt: '',
    ...patch,
  });
  const lists = (...videos: VideoItem[]): Playlist[] => [{ id: 'p', name: 'P', description: '', accentColor: '', createdAt: '', videos }];
  const lecture: Lecture = { kind: 'file', key: '', title: '01_Ratio', duration: 600.4, size: 5000 };
  it('is found by its size, its name, or at least its length', () => {
    expect(fitOf(video({ title: 'WhatsApp Video', fileSize: 5000 }), lecture)).toBe('sure');
    expect(fitOf(video({ fileSize: 4999 }), lecture)).toBe('sure');
    expect(fitOf(video({ duration: 0 }), lecture)).toBe('sure');
    expect(fitOf(video({ duration: 580 }), lecture)).toBe('length');
    expect(lengthGap(video({ duration: 580 }), lecture)).toBeCloseTo(-20.4);
    expect(fitOf(video({ title: 'Something', duration: 600.5 }), lecture)).toBe('guess');
    expect(fitOf(video({ title: 'Something', duration: 640 }), lecture)).toBeNull();
    expect(fitOf(video({ sourceType: 'youtube', youtubeId: 'abc' }), lecture)).toBeNull();
  });
  it('prefers the surest one, and the one that is open', () => {
    const found = findLecture(lists(video({ id: 'a', duration: 580 }), video({ id: 'b' }), video({ id: 'c' })), lecture, 'c');
    expect(found).toMatchObject({ playlistId: 'p', fit: 'sure', video: { id: 'c' } });
    expect(findLecture(lists(video({ title: 'x', duration: 9 })), lecture)).toBeNull();
  });
  it('tells the others what they need, and nothing about the disk', () => {
    expect(lectureOf(video({ src: 'blob:x', fileSize: 5000 }))).toEqual({ kind: 'file', key: '', title: '01 Ratio', duration: 600, size: 5000 });
    expect(lectureOf(video({ sourceType: 'youtube', youtubeId: 'dQw4w9WgXcQ', src: 'https://y' }))).toMatchObject({
      kind: 'youtube',
      key: 'dQw4w9WgXcQ',
    });
    expect(lectureOf(video({ sourceType: 'url', src: 'https://a.example/x.mp4' }))).toMatchObject({ kind: 'link', key: 'https://a.example/x.mp4' });
  });
});

describe('drawing together', () => {
  it('sends only what has changed', () => {
    const [a, b, c] = [line('a'), line('b'), line('c')];
    expect(inkBetween([a], [a, b])).toEqual({ add: [b], remove: [] });
    expect(inkBetween([a, b], [b])).toEqual({ add: [], remove: ['a'] });
    expect(inkBetween([a, b], [a, b])).toBeNull();
    // An undo can bring something back into the middle
    expect(inkBetween([a, c], [a, b, c])).toEqual({ add: [a, b, c], remove: [], isAll: true });
    const moved = { ...a, color: '#000000' };
    expect(applyInk([a, b], [moved], [])).toEqual([moved, b]);
  });
  it('sends a line in parts while it grows, and the other device puts them together', () => {
    vi.useFakeTimers();
    const there = new Board(() => {});
    const sent: InkMessage[] = [];
    const here = new Board((message) => {
      sent.push(message);
      there.receive('asha', message);
    });
    here.shareLive([line('a', 2)]);
    here.shareLive([line('a', 5)]);
    here.shareLive([line('a', 9)]);
    vi.advanceTimersByTime(100);
    expect(sent).toHaveLength(2);
    expect(there.friends.get('asha')!.live).toEqual([line('a', 9)]);
    expect(there.isUsed).toBe(true);
    here.shareLive(null);
    here.share([line('a', 9)]);
    expect(there.friends.get('asha')).toMatchObject({ live: [], finished: [line('a', 9)] });
    expect(there.layers()).toEqual([[line('a', 9)]]);
    there.clear();
    expect(there.isUsed).toBe(false);
    vi.useRealTimers();
  });
});

/* ---------- Two players, one lecture ---------- */

/** A video that runs with the clock of the test. */
class Video implements PlayerPort {
  private from = { time: 0, at: 0 };
  rate = 1;
  own = 1;
  room: number | null = null;
  playing = false;
  muted = false;
  mayStart = true;
  holds = false;
  changes = 0;
  jumps = 0;
  /** `costMs`: so long it stands still after a jump and after every change of the speed, like in Safari. */
  constructor(private readonly costMs = 0) {}
  getTime = () => this.from.time + (this.playing ? (Math.max(0, performance.now() - this.from.at) / 1000) * this.rate : 0);
  private keep(run: () => void) {
    this.from = { time: this.getTime(), at: Math.max(performance.now(), this.from.at) };
    run();
  }
  isReady = () => true;
  isPlaying = () => this.playing;
  isAtEnd = () => false;
  play = () => this.keep(() => (this.playing = this.mayStart));
  pause = () => this.keep(() => (this.playing = false));
  seek = (time: number) => {
    this.jumps += 1;
    this.from = { time, at: performance.now() + this.costMs };
  };
  reins = () => (this.costMs > 0 ? 'jumps' : 'fine');
  isMuted = () => this.muted;
  getSpeed = () => (this.holds ? 2 : this.own);
  setRoomSpeed = (rate: number | null) => {
    this.room = rate;
    if ((rate ?? this.own) === this.rate) return;
    this.changes += 1;
    this.keep(() => (this.rate = rate ?? this.own));
    this.from.at += this.costMs;
  };
  pickSpeed = (rate: number) => this.keep(() => (this.own = this.rate = rate));
  hold = (on: boolean) => this.keep(() => ((this.holds = on), (this.rate = this.getSpeed())));
}

describe('two players in one room', () => {
  const WAY_MS = 40;
  let leader: Video;
  let follower: Video;
  let lead: LeadingPlayback;
  let follow: FollowingPlayback;
  let mode: 'host' | 'all';
  let said: string[];
  let statuses: Status[];
  let blocked: boolean;
  const run = (ms: number) => vi.advanceTimersByTime(ms);
  const gap = () => Math.abs(leader.getTime() - follower.getTime());
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance'] });
    [leader, follower] = [new Video(), new Video()];
    [mode, said, statuses, blocked] = ['host', [], [], false];
    lead = new LeadingPlayback({
      tell: (state) => void setTimeout(() => follow.setState(state), WAY_MS),
      onMuted: () => {},
      onGranted: () => {},
    });
    follow = new FollowingPlayback({
      hostNow: () => performance.now(),
      mayControl: () => mode === 'all',
      hostName: () => 'Asha',
      wish: (id, what, value, position) => void setTimeout(() => lead.grant(what, value, position, 'ravi', id), WAY_MS),
      tell: (status) => statuses.push(status),
      say: (text) => said.push(text),
      onBlocked: (is) => (blocked = is),
    });
    lead.attach(leader);
    follow.attach(follower);
    run(500);
  });
  afterEach(() => {
    lead.close();
    follow.close();
    vi.useRealTimers();
  });

  it('play, jump, change the speed and pause at the same time', () => {
    lead.play();
    run(1500);
    expect(follower.playing).toBe(true);
    run(6000);
    expect(gap()).toBeLessThan(0.02);
    lead.seek(100);
    run(1500);
    expect(gap()).toBeLessThan(0.15);
    leader.pickSpeed(1.75);
    run(8000);
    expect(gap()).toBeLessThan(0.02);
    expect(follower.rate).toBeCloseTo(1.75, 1);
    lead.pause();
    run(600);
    expect(follower.playing).toBe(false);
    expect(gap()).toBeLessThan(0.001);
    expect(statuses[statuses.length - 1]).toMatchObject({ state: 'watching' });
  });

  it('stay together in Safari too, where the video stands still after every jump and every change of the speed', () => {
    follow.detach(follower);
    follower = new Video(400);
    follow.attach(follower);
    lead.play();
    run(12_000);
    expect(gap()).toBeLessThan(0.1);
    expect(follower.changes).toBe(0);
    // The host uses Smart Adaptive: his speed fades up and down
    const [changes, jumps] = [follower.changes, follower.jumps];
    for (const goal of [1.8, 1.2]) {
      while (leader.own !== goal) {
        const step = Math.max(-0.05, Math.min(0.03, goal - leader.own));
        leader.pickSpeed(Math.round((leader.own + step) * 100) / 100);
        run(100);
      }
      run(12_000);
      expect(gap()).toBeLessThan(0.25);
      expect(follower.rate).toBe(leader.own);
    }
    expect(follower.changes - changes).toBeLessThanOrEqual(3);
    expect(follower.jumps - jumps).toBeLessThanOrEqual(6);
    lead.pause();
    run(800);
    expect(gap()).toBeLessThan(0.001);
  });

  it('leaves the buttons to the host, but everybody may stop for himself', () => {
    follow.play();
    run(300);
    expect(leader.playing || follower.playing).toBe(false);
    expect(said[0]).toContain('Only Asha');
    lead.play();
    run(1000);
    follow.pause();
    run(3000);
    expect([leader.playing, follower.playing]).toEqual([true, false]);
    // Alone, he may look back
    follow.seek(0.5);
    run(300);
    expect(follower.getTime()).toBe(0.5);
    follow.play();
    run(5000);
    expect(gap()).toBeLessThan(0.03);
  });

  it('does what a friend wants when everybody may lead', () => {
    mode = 'all';
    lead.play();
    run(2000);
    follow.pause();
    run(300);
    expect(leader.playing).toBe(false);
    expect(gap()).toBeLessThan(0.001);
    follow.seek(42);
    run(300);
    expect(leader.getTime()).toBe(42);
    follow.play();
    run(3000);
    expect(leader.playing).toBe(true);
    expect(gap()).toBeLessThan(0.05);
    expect(follow.pickSpeed(1.5)).toBe(true);
    run(300);
    expect(leader.own).toBe(1.5);
    // He holds the video at double speed, and his connection breaks
    follow.hold(true);
    run(300);
    expect(leader.holds).toBe(true);
    lead.release('ravi');
    expect(leader.holds).toBe(false);
  });

  it('asks for a tap when the browser does not let the video start', () => {
    follower.mayStart = false;
    lead.play();
    run(4500);
    expect(blocked).toBe(true);
    follower.mayStart = true;
    follow.play();
    run(1000);
    expect(blocked).toBe(false);
    expect(follower.playing).toBe(true);
    run(5000);
    expect(gap()).toBeLessThan(0.03);
  });

  it('gives the student his own speed back at the end', () => {
    follower.own = 1.25;
    lead.play();
    run(2000);
    expect(follower.room).not.toBeNull();
    follow.detach(follower);
    expect(follower.room).toBeNull();
    expect(follower.rate).toBe(1.25);
  });
});
