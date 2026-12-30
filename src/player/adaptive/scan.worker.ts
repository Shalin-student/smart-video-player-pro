/// <reference lib="webworker" />
import { AudioSampleSink, BlobSource, Input, MATROSKA, MP4, QTFF, WEBM } from 'mediabunny';
import { FRAMES_PER_SEC, FrameMeter } from './frames';
import { planFromFrames } from './planner';
import type { ScanReply, ScanRequest } from './scanTypes';

// Reads the sound of a lecture ahead of the player and plans its speed.
// Nothing is copied or kept: every piece of sound is measured and dropped again.

const reply = (message: ScanReply) => postMessage(message);
let job = 0;
let clock: ReturnType<typeof setInterval> | null = null;

self.onmessage = (event: MessageEvent<ScanRequest>) => {
  const message = event.data;
  if (message.type === 'clock') {
    // A worker's clock keeps running at full pace when the tab is in the background
    if (clock) clearInterval(clock);
    clock = message.on ? setInterval(() => reply({ type: 'tick' }), 100) : null;
    return;
  }
  job += 1;
  if (message.type === 'scan') void scan(job, message);
};

/** Loudness of the lecture in `count` equal parts, 0-1. */
function peaksOf(voice: Float32Array, count: number): number[] {
  const size = voice.length / count;
  const parts = Array.from({ length: count }, (_, i) => {
    let sum = 0;
    const from = Math.floor(i * size);
    const to = Math.max(from + 1, Math.floor((i + 1) * size));
    for (let k = from; k < to; k++) sum += voice[k] * voice[k];
    return Math.sqrt(sum / (to - from));
  });
  const top = Math.max(...parts, 1e-6);
  return parts.map((part) => Math.round(Math.max(0.05, part / top) * 100) / 100);
}

const rest = (ms: number) => new Promise((done) => setTimeout(done, ms));

async function scan(id: number, request: Extract<ScanRequest, { type: 'scan' }>): Promise<void> {
  const { file, from } = request;
  try {
    const input = new Input({ source: new BlobSource(file), formats: [MP4, QTFF, WEBM, MATROSKA] });
    const track = await input.getPrimaryAudioTrack();
    if (!track || !(await track.canDecode())) {
      if (id === job) reply({ type: 'failed', reason: track ? 'codec' : 'silent' });
      return;
    }
    const duration = request.duration > 0 ? request.duration : await track.computeDuration();
    const total = Math.ceil(duration * FRAMES_PER_SEC) + 1;
    const voice = new Float32Array(total);
    const hiss = new Float32Array(total);
    const sink = new AudioSampleSink(track);
    const begin = Math.max(0, Math.min(duration - 1, from - 5));

    // First the part the student is about to hear, then the part before it
    const parts: [number, number][] =
      begin > 1
        ? [
            [begin, duration],
            [0, begin],
          ]
        : [[0, duration]];
    let nextPlanAt = 20;
    let measured = 0;
    let restAt = 600;
    let workStart = performance.now();
    for (const [start, end] of parts) {
      let frame = Math.round(start * FRAMES_PER_SEC);
      let meter: FrameMeter | null = null;
      let rate = 0;
      let left = new Float32Array(0);
      let right = new Float32Array(0);
      for await (const sample of sink.samples(start, end)) {
        if (id !== job) {
          sample.close();
          return;
        }
        const length = sample.numberOfFrames;
        if (left.length < length) {
          left = new Float32Array(length);
          right = new Float32Array(length);
        }
        if (!meter || rate !== sample.sampleRate) {
          rate = sample.sampleRate;
          meter = new FrameMeter(rate, (v, h) => {
            if (frame < total) {
              voice[frame] = v;
              hiss[frame] = h;
            }
            frame += 1;
          });
        }
        // A gap in the sound must not shift everything after it
        const expected = Math.round(sample.timestamp * FRAMES_PER_SEC);
        if (Math.abs(expected - frame) > 3) frame = Math.max(0, expected);
        sample.copyTo(left, { planeIndex: 0, format: 'f32-planar' });
        if (sample.numberOfChannels > 1) {
          sample.copyTo(right, { planeIndex: 1, format: 'f32-planar' });
          for (let i = 0; i < length; i++) left[i] = (left[i] + right[i]) / 2;
        }
        meter.push(left, length);
        measured += sample.duration;
        const done = sample.timestamp + sample.duration;
        sample.close();
        if (measured >= nextPlanAt && start === parts[0][0]) {
          const a = Math.round(start * FRAMES_PER_SEC);
          const b = Math.min(total, Math.round(done * FRAMES_PER_SEC));
          reply({
            type: 'plan',
            spans: planFromFrames(voice.subarray(a, b), hiss.subarray(a, b), start),
            done: false,
            progress: measured / duration,
          });
          nextPlanAt = measured * 1.8 + 20;
        }
        // The next 10 minutes are ready: from here on, leave half of the time to the video
        if (measured >= restAt) {
          await rest(Math.min(400, performance.now() - workStart));
          workStart = performance.now();
          restAt = measured + 60;
        }
      }
    }
    if (id === job) reply({ type: 'plan', spans: planFromFrames(voice, hiss), done: true, progress: 1, peaks: peaksOf(voice, 128) });
  } catch (error) {
    if (id === job) reply({ type: 'failed', reason: 'file', detail: String(error) });
  }
}
