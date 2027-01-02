import { onPhone, tell } from './bridge';
import { isPhoneAddress } from './files';

interface Keys {
  onPlay: () => void;
  onPause: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeekRelative: (delta: number) => void;
  onSeekTo: (time: number) => void;
}

const now = { title: '', playlist: '', playing: false, time: 0, length: 0, speed: 1 };
let sent = { ...now, at: 0 };
/** The picture of the open lecture. Null for YouTube, which does not allow a small window or sound with the screen off. */
let picture: HTMLVideoElement | null = null;

/** Android counts on by itself, so it only has to hear about changes. */
function report(): void {
  const passed = sent.playing ? ((performance.now() - sent.at) / 1000) * sent.speed : 0;
  const isSame =
    now.title === sent.title &&
    now.playlist === sent.playlist &&
    now.playing === sent.playing &&
    Math.abs(now.length - sent.length) < 1 &&
    Math.abs(now.speed - sent.speed) < 0.1 &&
    Math.abs(sent.time + passed - now.time) < 2;
  if (isSame) return;
  sent = { ...now, at: performance.now() };
  const place = picture?.getBoundingClientRect();
  tell('now', {
    ...now,
    own: picture !== null,
    width: picture?.videoWidth,
    height: picture?.videoHeight,
    place: place && [place.left, place.top, place.right, place.bottom],
    file: picture && isPhoneAddress(picture.currentSrc) ? new URL(picture.currentSrc).pathname : '',
  });
}

export function tellLecture(title: string, playlist: string): void {
  Object.assign(now, { title, playlist });
  report();
}

export function tellPosition(length: number, time: number, speed: number, playing: boolean): void {
  Object.assign(now, { length: length || 0, time: time || 0, speed, playing });
  report();
}

export function tellPicture(el: HTMLVideoElement | null): void {
  if (el === picture) return;
  picture = el;
  sent = { ...sent, title: '' };
  report();
}

/** Headphones, the lock screen, the small window, and the moment when the student leaves the app. */
export function onMediaKeys(keys: Keys): () => void {
  return onPhone<{ key: string; time?: number }>('media', ({ key, time = 0 }) => {
    if (key === 'play') keys.onPlay();
    else if (key === 'pause') keys.onPause();
    else if (key === 'next') keys.onNext();
    else if (key === 'previous') keys.onPrev();
    else if (key === 'forward') keys.onSeekRelative(10);
    else if (key === 'back') keys.onSeekRelative(-10);
    else if (key === 'seek') keys.onSeekTo(time);
  });
}
