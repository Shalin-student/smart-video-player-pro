import type { BrowserContext } from 'playwright-core';

interface Options {
  videoId?: string;
  playerVars?: { start?: number; list?: string };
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
      later(() => {
        if (this.gone) return;
        options.events?.onReady?.({ target: this });
        if (options.playerVars?.list && !this.getPlaylist()) options.events?.onError?.({ data: 150, target: this });
      }, 200);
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
    getPlaybackQuality = () => 'hd1080';
    getAvailableQualityLevels = () => ['hd2160', 'hd1080', 'large', 'auto'];
    getPlaylist = () =>
      ((window as unknown as { youTubeLists?: Record<string, string[]> }).youTubeLists ?? {})[this.options.playerVars?.list ?? ''] ?? null;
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

/** Playlists of the pretended YouTube: names, and the titles of the videos by ID. A video without a title was deleted. */
export type YouTubeLists = Record<string, { name: string; videos: Record<string, string | null> }>;

export async function replaceYouTube(context: BrowserContext, lists: YouTubeLists = {}): Promise<void> {
  const titles = () => Object.assign({}, ...Object.values(lists).map((list) => list.videos)) as Record<string, string | null>;
  await context.route(/youtube\.com|youtube-nocookie\.com|ytimg\.com/, (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/iframe_api') {
      const ids = Object.fromEntries(Object.entries(lists).map(([id, list]) => [id, Object.keys(list.videos)]));
      return route.fulfill({ contentType: 'text/javascript', body: `window.youTubeLists = ${JSON.stringify(ids)}; (${youTube})()` });
    }
    if (url.pathname === '/oembed') {
      const link = new URL(url.searchParams.get('url')!);
      const title = link.pathname === '/playlist' ? lists[link.searchParams.get('list')!]?.name : titles()[link.searchParams.get('v')!];
      const headers = { 'access-control-allow-origin': '*' };
      return title ? route.fulfill({ headers, json: { title } }) : route.fulfill({ headers, status: 404, body: 'Not Found' });
    }
    return route.abort();
  });
}
