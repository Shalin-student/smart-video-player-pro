import type { BrowserContext } from 'playwright-core';

interface Options {
  videoId?: string;
  playerVars?: { start?: number };
  events?: Partial<Record<'onReady' | 'onStateChange' | 'onPlaybackRateChange' | 'onError', (event: { data?: number; target: unknown }) => void>>;
}

/** Runs in the page in place of YouTube's own script: the same functions and events, without internet. */
function youTube() {
  const State = { UNSTARTED: -1, ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3, CUED: 5 };
  const later = (run: () => void, ms = 0) => setTimeout(run, ms);

  class Player {
    private readonly box = document.createElement('div');
    private readonly timer: ReturnType<typeof setInterval>;
    private state = State.CUED;
    private rate = 1;
    private time: number;
    private gone = false;

    constructor(
      place: HTMLElement,
      private readonly options: Options
    ) {
      this.time = options.playerVars?.start ?? 0;
      this.box.className = 'fake-youtube';
      place.replaceWith(this.box);
      this.timer = setInterval(() => {
        if (this.state === State.PLAYING) this.time += 0.05 * this.rate;
      }, 50);
      Object.assign(window, { youTubePlayer: this });
      later(() => !this.gone && options.events?.onReady?.({ target: this }), 200);
    }
    private set(state: number) {
      this.state = state;
      later(() => this.options.events?.onStateChange?.({ data: state, target: this }));
    }
    playVideo() {
      this.set(State.BUFFERING);
      later(() => this.set(State.PLAYING), 60);
    }
    pauseVideo() {
      this.set(State.PAUSED);
    }
    setPlaybackRate(rate: number) {
      if (rate === this.rate) return;
      this.rate = rate;
      later(() => this.options.events?.onPlaybackRateChange?.({ data: rate, target: this }));
    }
    seekTo(time: number) {
      this.time = time;
    }
    getPlaybackRate = () => this.rate;
    getAvailablePlaybackRates = () => [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
    getCurrentTime = () => this.time;
    getDuration = () => 600;
    getPlayerState = () => this.state;
    getVideoLoadedFraction = () => 0.5;
    getVideoData = () => ({ video_id: this.options.videoId, title: `Lecture ${this.options.videoId}` });
    setVolume() {}
    mute() {}
    unMute() {}
    destroy() {
      this.gone = true;
      clearInterval(this.timer);
      this.box.remove();
    }
  }
  const page = window as unknown as { YT: unknown; onYouTubeIframeAPIReady?: () => void };
  page.YT = { Player, PlayerState: State };
  page.onYouTubeIframeAPIReady?.();
}

export async function replaceYouTube(context: BrowserContext): Promise<void> {
  await context.route(/youtube\.com|youtube-nocookie\.com|ytimg\.com/, (route) =>
    route.request().url() === 'https://www.youtube.com/iframe_api'
      ? route.fulfill({ contentType: 'text/javascript', body: `(${youTube})()` })
      : route.abort()
  );
}
