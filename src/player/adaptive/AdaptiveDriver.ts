import { SubtitleCue } from '../../types/player';
import { SpeedController } from '../speed/SpeedController';
import { planFromCues, slowDownForDenseCues } from './cuePlanner';
import { ScanReply, ScanRequest } from './scanTypes';
import { ADAPTIVE_MAX, ADAPTIVE_MIN, nextAdaptiveRate, slowestBetween, speedAt, SpeedMap, SpeedSpan } from './speedMap';

export type AdaptiveStatus =
  | { state: 'off' }
  | { state: 'reading'; percent: number }
  | { state: 'ready' }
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
  /** Opens the video on the disk. Null for YouTube and web links: their sound cannot be read. */
  getFile: (() => Promise<Blob | null>) | null;
}

interface AdaptiveDeps {
  speed: SpeedController;
  getTime: () => number;
  createWorker: () => ScanWorker;
  loadPlan: (videoId: string, fileSize: number) => Promise<SpeedMap | null>;
  savePlan: (videoId: string, fileSize: number, map: SpeedMap) => Promise<void>;
  /** The scan also measures the loudness of the whole lecture. */
  onPeaks?: (videoId: string, peaks: number[]) => void;
}

/** After going back, the repeated part plays slowly, but not longer than this (seconds of video). */
const REPLAY_MAX_SEC = 15;
/** Reading restarts from the new place only after a jump this far past the part that is ready. */
const FAR_AHEAD_SEC = 900;

/**
 * Smart Adaptive. It has a speed plan for the lecture, made from the sound ahead of the player
 * (or from captions), and moves the speed along that plan ten times per second.
 */
export class AdaptiveDriver {
  private source: AdaptiveSource | null = null;
  private worker: ScanWorker | null = null;
  private file: Blob | null = null;
  private sound: SpeedSpan[] | null = null;
  private soundDone = false;
  private map: SpeedMap | null = null;
  private cues: SubtitleCue[] = [];
  private cueOffset = 0;
  private rate = ADAPTIVE_MIN;
  private playing = false;
  private replayUntil = 0;
  private run = 0;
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
    if (known) this.setSound(known.spans, true);
    else this.scanFrom(this.deps.getTime());
  }

  close(): void {
    this.run += 1;
    this.worker?.terminate();
    this.worker = null;
    this.source = null;
    this.file = null;
    this.sound = null;
    this.soundDone = false;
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
    if (this.sound) this.setSound(this.sound, this.soundDone);
    else if (this.status.state === 'captions') this.useCaptions('needs-captions');
    else if (this.status.state === 'unavailable') this.useCaptions(this.status.why);
  }

  setPlaying(playing: boolean): void {
    if (playing === this.playing) return;
    this.playing = playing;
    this.worker?.postMessage({ type: 'clock', on: playing });
    if (playing) this.jump();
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
      else if (this.source && this.file && this.sound) {
        void this.deps.savePlan(this.source.videoId, this.file.size, { spans: this.sound });
        this.deps.onPeaks?.(this.source.videoId, message.peaks);
      }
    } else {
      this.useCaptions(message.reason === 'silent' ? 'no-sound' : 'cannot-read');
    }
  }

  private scanFrom(from: number): void {
    if (!this.file || !this.source) return;
    this.worker?.postMessage({ type: 'scan', file: this.file, from, duration: this.source.duration });
  }

  private setSound(spans: SpeedSpan[], done: boolean): void {
    const first = this.map === null;
    this.sound = spans;
    this.soundDone = done;
    this.map = { spans: this.cues.length > 0 ? slowDownForDenseCues(spans, this.cues, this.cueOffset) : spans };
    if (done) this.setStatus({ state: 'ready' });
    if (first) this.rate = this.deps.speed.getSnapshot().rate;
  }

  private useCaptions(why: Extract<AdaptiveStatus, { state: 'unavailable' }>['why']): void {
    const duration = this.source?.duration ?? 0;
    const spans = this.cues.length > 0 ? planFromCues(this.cues, duration, this.cueOffset) : [];
    this.map = spans.length > 0 ? { spans } : null;
    this.setStatus(this.map ? { state: 'captions' } : { state: 'unavailable', why });
  }

  private limit(time: number, rate: number): number {
    // A repeated explanation plays at 1.0x. Its pauses may still be skipped quickly.
    const repeated = time < this.replayUntil && (speedAt(this.map, time) ?? 0) < ADAPTIVE_MAX;
    return repeated ? ADAPTIVE_MIN : rate;
  }

  private tick(): void {
    const time = this.deps.getTime();
    const next = nextAdaptiveRate(this.map, time, this.rate);
    if (next !== null) this.rate = this.limit(time, next);
    this.deps.speed.setAdaptiveRate(next === null ? null : this.rate);
  }

  /** After a jump the right speed must be there at once, not step by step. */
  private jump(time = this.deps.getTime()): void {
    const goal = slowestBetween(this.map, time, time + 0.4);
    if (goal === null) return;
    this.rate = this.limit(time, goal);
    this.deps.speed.setAdaptiveRate(this.rate);
  }

  private setStatus(status: AdaptiveStatus): void {
    this.status = status;
    this.listeners.forEach((listener) => listener());
  }
}
