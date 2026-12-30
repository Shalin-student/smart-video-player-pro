import { parseYouTubeUrl } from '../utils/format';
import { loadYouTubeIframeApi, YTPlayerInstance } from './youtubeBridge';

/** YouTube tells other apps only the first 200 videos of a playlist. */
export const MOST_VIDEOS = 200;
const TITLES_AT_ONCE = 8;
const WAIT_MS = 12_000;

export interface ListedVideo {
  youtubeId: string;
  /** Null when YouTube did not answer. The app learns the title when the video is opened. */
  title: string | null;
}

export interface YouTubeList {
  name: string | null;
  videos: ListedVideo[];
  /** Deleted and private videos, and videos that may not play in other apps. */
  leftOut: number;
}

export type ListProblem = 'private' | 'offline';

export class ListError extends Error {
  constructor(readonly problem: ListProblem) {
    super(problem);
  }
}

/**
 * The playlist that a link leads to. Lists that YouTube makes up for one person (mixes, "watch later", liked videos)
 * cannot be read by anybody else, so they count as no list.
 */
export function playlistIn(link: string): string | null {
  const id = parseYouTubeUrl(link)?.playlistId;
  return id && /^(PL|UU|FL|OLAK|EC|SP)[\w-]{8,}$/.test(id) ? id : null;
}

export const playlistLink = (listId: string) => `https://www.youtube.com/playlist?list=${listId}`;
export const videoLink = (youtubeId: string) => `https://www.youtube.com/watch?v=${youtubeId}`;

/** What YouTube tells everybody about a link: no key and no account are needed. */
const about = (link: string, signal: AbortSignal) => fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(link)}`, { signal });

/** Asks YouTube's own player, which is there only for this moment and cannot be seen. */
async function videosOf(listId: string, signal: AbortSignal): Promise<string[]> {
  const YT = await loadYouTubeIframeApi();
  if (!YT) throw new ListError('offline');
  signal.throwIfAborted();
  const place = document.createElement('div');
  place.setAttribute('aria-hidden', 'true');
  place.style.cssText = 'position:fixed;left:-600px;top:0;width:200px;height:200px;pointer-events:none';
  const mount = document.createElement('div');
  place.append(mount);
  document.body.append(place);
  let player: YTPlayerInstance | null = null;
  let poll: ReturnType<typeof setInterval> | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await new Promise<string[]>((resolve, reject) => {
      const look = () => {
        const ids = player?.getPlaylist?.();
        if (ids && ids.length > 0) resolve([...new Set(ids)]);
      };
      timer = setTimeout(() => reject(new ListError('offline')), WAIT_MS);
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
      player = new YT.Player(mount, {
        width: 200,
        height: 200,
        playerVars: { listType: 'playlist', list: listId, origin: window.location.origin },
        events: {
          onReady: () => {
            look();
            poll = setInterval(look, 150);
          },
          onStateChange: look,
          // The first video may be blocked although the list can be read
          onError: () => {
            look();
            setTimeout(() => reject(new ListError('private')), 1500);
          },
        },
      });
    });
  } finally {
    clearInterval(poll);
    clearTimeout(timer);
    try {
      (player as YTPlayerInstance | null)?.destroy();
    } catch {
      // gone already
    }
    place.remove();
  }
}

/** Reads the name of a YouTube playlist and all its videos with their titles. */
export async function readYouTubePlaylist(
  listId: string,
  signal: AbortSignal,
  onProgress: (done: number, total: number) => void
): Promise<YouTubeList> {
  const name = about(playlistLink(listId), signal)
    .then(async (answer) => (answer.ok ? ((await answer.json()) as { title?: string }).title?.trim() || null : null))
    .catch(() => null);
  const ids = await videosOf(listId, signal);
  onProgress(0, ids.length);

  const titles = new Map<string, string | null>();
  const gone = new Set<string>();
  const queue = [...ids];
  let done = 0;
  const work = async () => {
    for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
      signal.throwIfAborted();
      let title: string | null = null;
      try {
        const answer = await about(videoLink(id), signal);
        if (answer.ok) title = ((await answer.json()) as { title?: string }).title?.trim() || null;
        else if ([400, 401, 403, 404].includes(answer.status)) gone.add(id);
      } catch {
        // No answer: the title comes when the video is opened
      }
      titles.set(id, title);
      done += 1;
      onProgress(done, ids.length);
    }
  };
  await Promise.all(Array.from({ length: TITLES_AT_ONCE }, work));
  signal.throwIfAborted();
  // Nearly everything refused: then YouTube is only tired of the questions, and the videos are fine
  const leftOut = gone.size > ids.length / 2 ? new Set<string>() : gone;
  return {
    name: await name,
    videos: ids.filter((id) => !leftOut.has(id)).map((youtubeId) => ({ youtubeId, title: titles.get(youtubeId) ?? null })),
    leftOut: leftOut.size,
  };
}
