// Official YouTube IFrame Player API loader + typed player controller wrapper.
// Enables real-time time tracking, playback speed, resume, bookmark timestamps, and 95% auto-complete on YouTube videos.

export interface YTPlayerInstance {
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void;
  setPlaybackRate: (rate: number) => void;
  getPlaybackRate?: () => number;
  getAvailablePlaybackRates?: () => number[];
  setVolume: (vol0to100: number) => void;
  mute: () => void;
  unMute: () => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlayerState: () => number;
  getVideoLoadedFraction?: () => number;
  /** YouTube only tells them. Nobody can set them. */
  getPlaybackQuality?: () => string;
  getAvailableQualityLevels?: () => string[];
  /** The videos of a playlist, 200 at most. */
  getPlaylist?: () => string[] | null;
  getVideoData?: () => { video_id?: string; title?: string; author?: string };
  getIframe?: () => HTMLIFrameElement;
  loadModule?: (moduleName: string) => void;
  unloadModule?: (moduleName: string) => void;
  setOption?: (moduleName: string, option: string, value: unknown) => void;
  destroy: () => void;
}

interface YTGlobal {
  Player: new (
    el: HTMLElement | string,
    opts: {
      width?: string | number;
      height?: string | number;
      videoId?: string;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: (e: { target: YTPlayerInstance }) => void;
        onStateChange?: (e: { data: number; target: YTPlayerInstance }) => void;
        onPlaybackRateChange?: (e: { data: number; target: YTPlayerInstance }) => void;
        onError?: (e: { data: number; target: YTPlayerInstance }) => void;
      };
    }
  ) => YTPlayerInstance;
  PlayerState: {
    ENDED: 0;
    PLAYING: 1;
    PAUSED: 2;
    BUFFERING: 3;
    CUED: 5;
  };
}

let apiPromise: Promise<YTGlobal | null> | null = null;

export function loadYouTubeIframeApi(): Promise<YTGlobal | null> {
  if (typeof window === 'undefined') return Promise.resolve(null);
  const win = window as unknown as { YT?: YTGlobal; onYouTubeIframeAPIReady?: () => void };
  if (win.YT && win.YT.Player) return Promise.resolve(win.YT);
  if (apiPromise) return apiPromise;

  apiPromise = new Promise<YTGlobal | null>((resolve) => {
    let settled = false;
    const finish = (val: YTGlobal | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeout);
      window.clearInterval(pollReady);
      if (!val) apiPromise = null;
      resolve(val);
    };
    const timeout = window.setTimeout(() => finish(win.YT && win.YT.Player ? win.YT : null), 9500);
    // Poll as well in case an existing <script> finished between attempts or another handler replaced onYouTubeIframeAPIReady
    const pollReady = window.setInterval(() => {
      if (win.YT && win.YT.Player) finish(win.YT);
    }, 120);
    const prevReady = win.onYouTubeIframeAPIReady;
    win.onYouTubeIframeAPIReady = () => {
      prevReady?.();
      finish(win.YT ?? null);
    };

    const existing = document.querySelector('script[src="https://www.youtube.com/iframe_api"]');
    if (!existing) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.onerror = () => {
        script.remove();
        finish(null);
      };
      document.head.appendChild(script);
    }
  });

  return apiPromise;
}
