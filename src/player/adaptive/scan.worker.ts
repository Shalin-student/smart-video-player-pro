/// <reference lib="webworker" />
import { AudioSampleSink, BlobSource, CustomSource, EncodedPacketSink, Input, MATROSKA, MP4, QTFF, VideoSampleSink, WEBM } from 'mediabunny';
import { isApp } from '../../phone/bridge';
import { readPart } from '../../phone/files';
import { LOOK_HEIGHT, LOOK_WIDTH, toGrey } from './board';
import { FaceFinder } from './faces';
import { FRAMES_PER_SEC, FrameMeter } from './frames';
import { pictures } from './pictures';
import { planFromFrames } from './planner';
import type { ScanFile, ScanReply, ScanRequest } from './scanTypes';
import { addScenes, firstUnseen, SceneReader, type SceneSpan } from './scenes';

// Reads a lecture ahead of the player: its sound for a speed plan, and its picture to know what the teacher does.
// Nothing is copied or kept: every piece is measured and dropped again. Nothing leaves this computer.

const reply = (message: ScanReply) => postMessage(message);
let job = 0;
let lookJob = 0;
let clock: ReturnType<typeof setInterval> | null = null;
/** Where the student is. The picture is only read a little ahead of that. */
let studentAt = 0;
const AHEAD_SEC = 150;

self.onmessage = (event: MessageEvent<ScanRequest>) => {
  const message = event.data;
  if (message.type === 'clock') {
    // A worker's clock keeps running at full pace when the tab is in the background
    if (clock) clearInterval(clock);
    clock = message.on ? setInterval(() => reply({ type: 'tick' }), 100) : null;
    return;
  }
  if (message.type === 'at') {
    studentAt = message.time;
    return;
  }
  if (message.type === 'glance') {
    glance(message.file, message.times).then(
      (looks) => reply({ type: 'glances', looks }),
      () => reply({ type: 'glances', looks: [] })
    );
    return;
  }
  if (message.type === 'sound') {
    open(message.file)
      .getPrimaryAudioTrack()
      .then(async (track) => track !== null && !(await track.canDecode()))
      .catch(() => false)
      .then((isUnknown) => reply({ type: 'sound', isUnknown }));
    return;
  }
  if (message.type === 'scan') {
    job += 1;
    void scan(job, message);
    return;
  }
  lookJob += 1;
  studentAt = message.from;
  // Without the picture, the sound alone decides
  look(lookJob, message).catch(() => {});
};

const inputs = new WeakMap<ScanFile, Input>();
/** Reading the table of contents of a long lecture takes a moment, so it is read only once. */
function open(file: ScanFile): Input {
  let input = inputs.get(file);
  if (!input) {
    const source =
      isApp && 'url' in file
        ? new CustomSource({ getSize: () => file.size, read: (from, to) => readPart(file.url, from, to), prefetchProfile: 'network' })
        : new BlobSource(file as Blob);
    input = new Input({ source, formats: [MP4, QTFF, WEBM, MATROSKA] });
    inputs.set(file, input);
  }
  return input;
}

const rest = (ms: number) => new Promise((done) => setTimeout(done, ms));

async function scan(id: number, request: Extract<ScanRequest, { type: 'scan' }>): Promise<void> {
  const { file, from } = request;
  try {
    const track = await open(file).getPrimaryAudioTrack();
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
    if (id === job) reply({ type: 'plan', spans: planFromFrames(voice, hiss), done: true, progress: 1 });
  } catch (error) {
    if (id === job) reply({ type: 'failed', reason: 'file', detail: String(error) });
  }
}

let faces: Promise<FaceFinder> | null = null;
function loadFaces(): Promise<FaceFinder> {
  faces ??= fetch(new URL('./faces.bin', import.meta.url))
    .then((answer) => {
      if (!answer.ok) throw new Error(answer.statusText);
      return answer.arrayBuffer();
    })
    .then((data) => new FaceFinder(data));
  faces.catch(() => (faces = null));
  return faces;
}

/** Looks at the picture every few seconds of the lecture: does the teacher write, or look at the class? */
async function look(id: number, request: Extract<ScanRequest, { type: 'look' }>): Promise<void> {
  const { file } = request;
  const wanted = () => id === lookJob;
  const [track, finder] = await Promise.all([open(file).getPrimaryVideoTrack(), loadFaces()]);
  if (!track || !(await track.canDecode())) return;
  const duration = request.duration > 0 ? request.duration : await track.computeDuration();
  const canvas = new OffscreenCanvas(LOOK_WIDTH, LOOK_HEIGHT);
  const paper = canvas.getContext('2d', { willReadFrequently: true, alpha: false })!;
  paper.imageSmoothingQuality = 'high';
  let seen = request.seen;
  let from = firstUnseen(seen, request.from);
  while (wanted() && from < duration - 1) {
    const start = from;
    const reader = new SceneReader((grey) => finder.looksAtUs(grey));
    let news: SceneSpan[] = [];
    let sentAt = 0;
    let workStart = performance.now();
    const add = (spans: SceneSpan[]) => spans.forEach((span) => span.end > start && news.push({ ...span, start: Math.max(start, span.start) }));
    const send = () => {
      sentAt = performance.now();
      if (news.length === 0) return;
      seen = addScenes(seen, news);
      reply({ type: 'scenes', spans: news });
      news = [];
    };
    const near = async (time: number) => {
      // The next half minute is ready: from here on, leave half of the time to the video
      if (time > studentAt + 30) await rest(Math.min(400, performance.now() - workStart));
      while (wanted() && time > studentAt + AHEAD_SEC) {
        send();
        await rest(1000);
      }
      workStart = performance.now();
      // What is known already is not read again
      return wanted() && firstUnseen(seen, time) - time < 20;
    };
    let end = start;
    // The board has to be known before something new can be seen on it, so it begins a little earlier
    for await (const sample of pictures(track, Math.max(0, start - 8), near)) {
      end = sample.timestamp;
      paper.fillRect(0, 0, LOOK_WIDTH, LOOK_HEIGHT);
      sample.drawWithFit(paper, { fit: 'contain' });
      sample.close();
      if (!wanted()) return;
      const grey = new Uint8Array(LOOK_WIDTH * LOOK_HEIGHT);
      toGrey(paper.getImageData(0, 0, LOOK_WIDTH, LOOK_HEIGHT).data, grey);
      add(reader.add(end, grey));
      if (performance.now() - sentAt > 700) send();
    }
    add(reader.finish());
    send();
    if (end <= start) return;
    from = firstUnseen(seen, end);
  }
}

/** The complete picture right before each moment. Opening those costs almost nothing. */
async function glance(file: ScanFile, times: number[]): Promise<(Uint8Array | null)[]> {
  const track = await open(file).getPrimaryVideoTrack();
  if (!track || !(await track.canDecode())) return [];
  const packets = new EncodedPacketSink(track);
  const samples = new VideoSampleSink(track);
  const canvas = new OffscreenCanvas(LOOK_WIDTH, LOOK_HEIGHT);
  const paper = canvas.getContext('2d', { willReadFrequently: true, alpha: false })!;
  paper.imageSmoothingQuality = 'high';
  const looks: (Uint8Array | null)[] = [];
  for (const time of times) {
    const key = await packets.getKeyPacket(time, { metadataOnly: true });
    const sample = key && (await samples.getSample(key.timestamp));
    if (!sample) {
      looks.push(null);
      continue;
    }
    sample.drawWithFit(paper, { fit: 'fill' });
    sample.close();
    const grey = new Uint8Array(LOOK_WIDTH * LOOK_HEIGHT);
    toGrey(paper.getImageData(0, 0, LOOK_WIDTH, LOOK_HEIGHT).data, grey);
    looks.push(grey);
  }
  return looks;
}
