import { EncodedPacketSink, type InputVideoTrack, type VideoSample, VideoSampleSink } from 'mediabunny';

/** Seconds between two looks. Teachers do not write faster than that. */
const LOOK_SEC = 2.6;
/** If the file has a complete picture at least this often, only those are opened: that costs almost nothing. */
const OFTEN_SEC = 6;
const SELDOM_SEC = 3.6;
/** Pictures between two complete ones need all pictures before them. More than this many seconds are not worth it. */
const TOO_FAR_SEC = 60;

/**
 * Pictures of a lecture, a few seconds apart.
 * `until` waits until the student is near a moment, and answers false when the pictures are not wanted any more.
 */
export async function* pictures(track: InputVideoTrack, from: number, until: (time: number) => Promise<boolean>): AsyncGenerator<VideoSample> {
  const packets = new EncodedPacketSink(track);
  const samples = new VideoSampleSink(track);
  const times = { metadataOnly: true };
  let key = (await packets.getKeyPacket(from, times)) ?? (await packets.getFirstKeyPacket(times));
  if (!key) return;
  const first = key.timestamp;
  let ahead = key;
  let count = 0;
  while (count < 8) {
    const next = await packets.getNextKeyPacket(ahead, times);
    if (!next) break;
    ahead = next;
    count += 1;
  }

  let last = -Infinity;
  if (count > 0 && (ahead.timestamp - first) / count <= OFTEN_SEC) {
    while (key) {
      const moments: number[] = [];
      while (key && moments.length < 6) {
        if (key.timestamp >= last + LOOK_SEC) {
          last = key.timestamp;
          moments.push(last);
        }
        key = await packets.getNextKeyPacket(key, times);
      }
      if (moments.length === 0 || !(await until(moments[0]))) return;
      for await (const sample of samples.samplesAtTimestamps(moments)) if (sample) yield sample;
    }
    return;
  }

  if (from - first > TOO_FAR_SEC) return;
  for await (const sample of samples.samples(from)) {
    if (sample.timestamp < last + SELDOM_SEC) {
      sample.close();
      continue;
    }
    last = sample.timestamp;
    yield sample;
    if (!(await until(last))) return;
  }
}
