import type { YTPlayerInstance } from '../lib/youtubeBridge';
import { originals } from './speed/originals';

/** One way to control a video, no matter if it is a file on the disk or a YouTube video. */
export interface Media {
  /** Fails when the browser does not allow it to start by itself. */
  play(): Promise<void>;
  pause(): void;
  isPlaying(): boolean;
  getTime(): number;
  getDuration(): number;
  seek(time: number): void;
  setVolume(volume: number, muted: boolean): void;
}

const quietly = <T>(run: () => T, otherwise: T): T => {
  try {
    return run() ?? otherwise;
  } catch {
    return otherwise;
  }
};

export function videoMedia(el: HTMLVideoElement): Media {
  return {
    play: () => originals.play(el),
    pause: () => originals.pause(el),
    isPlaying: () => !el.paused && !el.ended,
    getTime: () => el.currentTime,
    getDuration: () => (Number.isFinite(el.duration) ? el.duration : 0),
    seek: (time) => {
      el.currentTime = time;
    },
    setVolume: (volume, muted) => {
      el.volume = volume;
      el.muted = muted;
    },
  };
}

export function youTubeMedia(player: YTPlayerInstance): Media {
  return {
    play: async () => quietly(() => player.playVideo(), undefined),
    pause: () => quietly(() => player.pauseVideo(), undefined),
    isPlaying: () => quietly(() => player.getPlayerState() === 1, false),
    getTime: () => quietly(() => player.getCurrentTime(), 0),
    getDuration: () => quietly(() => player.getDuration(), 0),
    seek: (time) => quietly(() => player.seekTo(time, true), undefined),
    setVolume: (volume, muted) =>
      quietly(() => {
        player.setVolume(Math.round(volume * 100));
        if (muted) player.mute();
        else player.unMute();
      }, undefined),
  };
}

/** Used only when YouTube's own script could not load: a plain embed that still understands play and pause. */
export function plainEmbedMedia(frame: HTMLIFrameElement, onPlaying: (playing: boolean) => void): Media {
  let playing = false;
  const send = (func: string, args: unknown[] = []) =>
    quietly(() => frame.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args }), '*'), undefined);
  const set = (next: boolean) => {
    playing = next;
    send(next ? 'playVideo' : 'pauseVideo');
    onPlaying(next);
  };
  return {
    play: async () => set(true),
    pause: () => set(false),
    isPlaying: () => playing,
    getTime: () => 0,
    getDuration: () => 0,
    seek: (time) => void send('seekTo', [time, true]),
    setVolume: (volume, muted) => {
      send('setVolume', [Math.round(volume * 100)]);
      send(muted ? 'mute' : 'unMute');
    },
  };
}
