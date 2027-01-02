import { forWorker } from '../../phone/files';
import { SubtitleCue } from '../../types/player';
import { SpeedController } from '../speed/SpeedController';
import { planFromCues, slowDownForDenseCues } from './cuePlanner';
import { ScanReply, ScanRequest } from './scanTypes';
import { addScenes, firstUnseen, mixScenes, type Scene, sceneAt, type SceneSpan } from './scenes';
import { ADAPTIVE_MAX, ADAPTIVE_MIN, calmRate, goalAt, nextAdaptiveRate, speedAt, SpeedMap, SpeedSpan } from './speedMap';
import type { LecturePlan } from './speedMapStore';

/** Why the speed is what it is right now. */
export type AdaptiveReason = Scene | 'quiet' | 'repeated';

export type AdaptiveStatus =
  | { state: 'off' }
  | { state: 'reading'; percent: number }
  | { state: 'ready'; now?: AdaptiveReason }
  | { state: 'captions' }
  | { state: 'unavailable'; why: 'no-sound' | 'cannot-read' | 'needs-captions' };

/** The part of a Worker the driver uses. Tests pass a fake one. */
export interface ScanWorker {
  onmessage: ((event: MessageEvent<ScanReply>) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
  postMessage(message: ScanRequest): void;
  terminate(): void;
}

export interface AdaptiveSource {
  videoId: string;
  /** Seconds, or 0 when it is not known yet. */
  duration: number;
  /** Opens the video on the disk. Null for YouTube and web links: they cannot be read. */
  getFile: (() => Promise<Blob | null>) | null;
}

interface AdaptiveDeps {
  speed: SpeedController;
  getTime: () => number;
  createWorker: () => ScanWorker;
  loadPlan: (videoId: string, fileSize: number) => Promise<LecturePlan | null>;
  savePlan: (videoId: string, fileSize: number, plan: LecturePlan) => Promise<void>;
  /** Few changes instead of soft ones: every change costs a moment here. */
  isCalm?: boolean;
}

/** After going back, the repeated part plays slowly, but not longer than this (seconds of video). */
const REPLAY_MAX_SEC = 15;
/** Reading restarts from the new place only after a jump this far past the part that is ready. */
const FAR_AHEAD_SEC = 900;
/** While the student drags the seek bar, the picture is not read at every place. */
const SETTLE_MS = 500;
const TICKS_PER_REPORT = 20;
const TICKS_PER_SAVE = 900;

/**
 * Smart Adaptive. It has a speed plan for the lecture and moves the speed softly along it, ten times per second.
 * The plan comes from the sound (how fast does the teacher talk?) and from the picture (does he write, or look
 * at the class?), both read a little ahead of the player. Without a file, captions have to be enough.
 */
export class AdaptiveDriver {
  private source: AdaptiveSource | null = null;
  private worker: ScanWorker | null = null;
  private file: Blob | null = null;
  private sound: SpeedSpan[] | null = null;
  private soundDone = false;
  private scenes: SceneSpan[] = [];
  /** The part of the picture that is being read. */
  private looking = { from: 0, to: 0 };
  private unsaved = false;
  private map: SpeedMap | null = null;
  private cues: SubtitleCue[] = [];
  private cueOffset = 0;
  private rate = ADAPTIVE_MIN;
  private playing = false;
  private replayUntil = 0;
  private run = 0;
  private ticks = 0;
  private changedAt = 0;
  private wasRepeated = false;
  private settle: ReturnType<typeof setTimeout> | undefined;
  private status: AdaptiveStatus = { state: 'off' };
  private readonly listeners = new Set<() => void>();

  constructor(private readonly deps: AdaptiveDeps) {}

  async open(source: AdaptiveSource, cues: SubtitleCue[], cueOffset: number): Promise<void> {
    this.close();
    const run = this.run;
    this.source = source;
    this.cues = cues;
    this.cueOffset = cueOffset;
    this.deps.speed.setAdaptive(true);
    this.worker = this.deps.createWorker();
    this.worker.onmessage = (event) => this.receive(event.data);
    this.worker.onerror = () => this.receive({ type: 'failed', reason: 'file' });
    this.worker.postMessage({ type: 'clock', on: this.playing });
    if (!source.getFile) {
      this.useCaptions('needs-captions');
      return;
    }
    this.setStatus({ state: 'reading', percent: 0 });
    const file = await source.getFile().catch(() => null);
    if (run !== this.run) return;
    if (!file) {
      this.useCaptions('cannot-read');
      return;
    }
    this.file = file;
    const known = await this.deps.loadPlan(source.videoId, file.size);
    if (run !== this.run) return;
    if (known) {
      this.scenes = known.scenes;
      this.setSound(known.spans, true);
    } else this.scanFrom(this.deps.getTime());
    this.lookFrom(this.deps.getTime());
  }

  close(): void {
    this.save();
    clearTimeout(this.settle);
    this.run += 1;
    this.worker?.terminate();
    this.worker = null;
    this.source = null;
    this.file = null;
    this.sound = null;
    this.soundDone = false;
    this.scenes = [];
    this.map = null;
    this.replayUntil = 0;
    this.deps.speed.setAdaptive(false);
    this.setStatus({ state: 'off' });
  }

  setCaptions(cues: SubtitleCue[], cueOffset: number): void {
    if (cues === this.cues && cueOffset === this.cueOffset) return;
    this.cues = cues;
    this.cueOffset = cueOffset;
    if (!this.source) return;
    if (this.sound) this.makeMap();
    else if (this.status.state === 'captions') this.useCaptions('needs-captions');
    else if (this.status.state === 'unavailable') this.useCaptions(this.status.why);
  }

  setPlaying(playing: boolean): void {
    if (playing === this.playing) return;
    this.playing = playing;
    this.worker?.postMessage({ type: 'clock', on: playing });
    if (playing) this.jump();
    else this.save();
  }

  /** The student moved in the video. Going back means: "I did not get that". */
  seeked(from: number, to: number): void {
    if (!this.source) return;
    if (from - to >= 1.8) this.replayUntil = Math.min(from, to + REPLAY_MAX_SEC);
    else if (to >= this.replayUntil || to < this.replayUntil - REPLAY_MAX_SEC) this.replayUntil = 0;
    if (this.sound && !this.soundDone && this.file) {
      const last = this.sound[this.sound.length - 1];
      if (last && to > last.end + FAR_AHEAD_SEC) this.scanFrom(to);
    }
    this.jump(to);
    clearTimeout(this.settle);
    this.settle = setTimeout(() => {
      const time = this.deps.getTime();
      // Still inside the part that is being read: go on there
      if (time >= this.looking.from - 1 && time <= this.looking.to + 5) this.worker?.postMessage({ type: 'at', time });
      else this.lookFrom(time);
    }, SETTLE_MS);
  }

  getStatus = (): AdaptiveStatus => this.status;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private receive(message: ScanReply): void {
    if (message.type === 'tick') {
      this.tick();
    } else if (message.type === 'plan') {
      this.setSound(message.spans, message.done);
      if (!message.done) this.setStatus({ state: 'reading', percent: Math.round(message.progress * 100) });
      else {
        this.unsaved = true;
        this.save();
      }
    } else if (message.type === 'scenes') {
      this.scenes = addScenes(this.scenes, message.spans);
      this.looking.to = Math.max(this.looking.to, message.spans[message.spans.length - 1]?.end ?? 0);
      this.unsaved = true;
      this.makeMap();
    } else if (message.type === 'failed') {
      this.useCaptions(message.reason === 'silent' ? 'no-sound' : 'cannot-read');
    }
  }

  private scanFrom(from: number): void {
    if (!this.file || !this.source) return;
    this.worker?.postMessage({ type: 'scan', file: forWorker(this.file), from, duration: this.source.duration });
  }

  /** Reads the picture from here on, unless all of it is known. */
  private lookFrom(from: number): void {
    const { file, source, scenes } = this;
    if (!file || !source) return;
    const unseen = firstUnseen(scenes, from);
    if (source.duration > 0 && unseen >= source.duration - 1) return;
    this.looking = { from: unseen, to: unseen };
    this.worker?.postMessage({ type: 'look', file: forWorker(file), from, duration: source.duration, seen: scenes });
  }

  private save(): void {
    if (!this.unsaved || !this.source || !this.file || !this.sound || !this.soundDone) return;
    this.unsaved = false;
    void this.deps.savePlan(this.source.videoId, this.file.size, { spans: this.sound, scenes: this.scenes });
  }

  private setSound(spans: SpeedSpan[], done: boolean): void {
    if (this.map === null) this.rate = this.deps.speed.getSnapshot().rate;
    this.sound = spans;
    this.soundDone = done;
    this.makeMap();
    if (done) this.setStatus({ state: 'ready' });
  }

  private makeMap(): void {
    if (!this.sound) return;
    const spans = mixScenes(this.sound, this.scenes);
    this.map = { spans: this.cues.length > 0 ? slowDownForDenseCues(spans, this.cues, this.cueOffset) : spans };
  }

  private useCaptions(why: Extract<AdaptiveStatus, { state: 'unavailable' }>['why']): void {
    const duration = this.source?.duration ?? 0;
    const spans = this.cues.length > 0 ? planFromCues(this.cues, duration, this.cueOffset) : [];
    this.map = spans.length > 0 ? { spans } : null;
    this.setStatus(this.map ? { state: 'captions' } : { state: 'unavailable', why });
  }

  private isRepeated(time: number): boolean {
    // A repeated explanation plays at 1.0x. Its pauses may still be skipped quickly.
    return time < this.replayUntil && (this.deps.isCalm || (speedAt(this.map, time) ?? 0) < ADAPTIVE_MAX);
  }

  private tick(): void {
    const time = this.deps.getTime();
    const isRepeated = this.isRepeated(time);
    const top = isRepeated ? ADAPTIVE_MIN : ADAPTIVE_MAX;
    // The repeated part is over: the next change does not have to wait
    if (this.wasRepeated && !isRepeated) this.changedAt = -Infinity;
    this.wasRepeated = isRepeated;
    const next = this.deps.isCalm
      ? calmRate(this.map, time, this.rate, this.ticks - this.changedAt, top)
      : nextAdaptiveRate(this.map, time, this.rate, top);
    if (next !== null && next !== this.rate) {
      this.rate = next;
      this.changedAt = this.ticks;
    }
    this.deps.speed.setAdaptiveRate(next);
    this.ticks += 1;
    if (this.ticks % TICKS_PER_SAVE === 0) this.save();
    if (this.ticks % TICKS_PER_REPORT !== 0) return;
    this.worker?.postMessage({ type: 'at', time });
    this.tellReason(time);
  }

  private tellReason(time: number): void {
    if (this.status.state !== 'ready') return;
    const quiet = (speedAt(this.sound && { spans: this.sound }, time) ?? 0) >= ADAPTIVE_MAX;
    const scene = sceneAt(this.scenes, time);
    const now = this.isRepeated(time) ? 'repeated' : quiet && scene !== 'writing' ? 'quiet' : (scene ?? undefined);
    if (now !== this.status.now) this.setStatus({ state: 'ready', now });
  }

  /** After a jump the right speed must be there at once, not step by step. */
  private jump(time = this.deps.getTime()): void {
    const goal = this.deps.isCalm ? calmRate(this.map, time, 0, Infinity) : goalAt(this.map, time, speedAt(this.map, time) ?? ADAPTIVE_MIN);
    if (goal === null) return;
    this.rate = this.isRepeated(time) ? ADAPTIVE_MIN : Math.round(goal * 100) / 100;
    this.changedAt = this.ticks;
    this.deps.speed.setAdaptiveRate(this.rate);
  }

  private setStatus(status: AdaptiveStatus): void {
    this.status = status;
    this.listeners.forEach((listener) => listener());
  }
}
