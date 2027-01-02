import { isApp } from '../phone/bridge';
import { AppView } from '../types/player';

export const WEBSITE = 'https://shalinchaudhary.me/smart-video-player-pro/';

/** What a friend has to open. The Android app has no address that works for others, so its links go to the website. */
export const addressForFriends = () => (isApp ? WEBSITE : window.location.origin + window.location.pathname);

export interface Route {
  view: AppView;
  playlistId?: string;
  videoId?: string;
}

const VIEWS: Record<string, AppView> = {
  home: 'home',
  library: 'home',
  universe: 'universe',
  analytics: 'analytics',
  dashboard: 'analytics',
  planning: 'planning',
  planner: 'planning',
  rank: 'rank',
  quests: 'rank',
  docs: 'docs',
  guide: 'docs',
  story: 'story',
  player: 'player',
};

function decode(part: string | undefined): string | undefined {
  if (!part) return undefined;
  try {
    return decodeURIComponent(part);
  } catch {
    return undefined; // a broken link
  }
}

export function readRoute(hash = window.location.hash): Route {
  const [head, playlistId, videoId] = hash.replace(/^#\/?/, '').trim().split('/');
  const view = VIEWS[head] ?? 'home';
  return view === 'player' ? { view, playlistId: decode(playlistId), videoId: decode(videoId) } : { view };
}

export function hashFor(view: AppView, playlistId: string, videoId: string): string {
  return view === 'player' ? `#player/${encodeURIComponent(playlistId)}/${encodeURIComponent(videoId)}` : `#${view}`;
}
