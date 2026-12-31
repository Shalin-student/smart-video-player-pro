import React from 'react';
import { ListVideo, RotateCw } from 'lucide-react';
import { MOST_VIDEOS } from '../../lib/youtubePlaylist';
import type { ListState } from './useYouTubeLists';

interface YouTubeListCardProps {
  state: ListState;
  /** The link leads to one video of the playlist: the student can also take only that one. */
  onlyOne: boolean | null;
  onOnlyOne: (only: boolean) => void;
  /** Videos that are in the chosen playlist of the app already. */
  there: Set<string>;
  /** Videos that the student does not want. */
  unwanted: Set<string>;
  onUnwanted: (ids: string[], unwanted: boolean) => void;
  onAgain: () => void;
}

const videos = (count: number) => `${count} ${count === 1 ? 'video' : 'videos'}`;

/** A YouTube playlist before it is added: its name and all its videos, each with a check mark. */
export const YouTubeListCard: React.FC<YouTubeListCardProps> = ({ state, onlyOne, onOnlyOne, there, unwanted, onUnwanted, onAgain }) => {
  const list = state.state === 'ready' ? state.list : null;
  const fresh = list?.videos.filter((video) => !there.has(video.youtubeId)) ?? [];
  const chosen = fresh.filter((video) => !unwanted.has(video.youtubeId)).length;
  return (
    <div className="yt-list" data-testid="youtube-list">
      <div className="yt-list-head">
        <ListVideo size={20} />
        <b className="is-cut">
          {list ? (list.name ?? 'YouTube playlist') : state.state === 'reading' ? 'Reading the playlist…' : 'YouTube playlist'}
        </b>
        {list && <span className="chip is-yellow">{videos(list.videos.length)}</span>}
      </div>
      {onlyOne !== null && (
        <div className="segment is-full" role="group" aria-label="What to add">
          <button type="button" aria-pressed={!onlyOne} onClick={() => onOnlyOne(false)}>
            Whole playlist
          </button>
          <button type="button" aria-pressed={onlyOne} onClick={() => onOnlyOne(true)}>
            Only this video
          </button>
        </div>
      )}
      {!onlyOne && state.state === 'reading' && (
        <div className="yt-list-wait" role="status">
          <i style={{ width: `${state.total > 0 ? Math.max(6, (state.done / state.total) * 100) : 6}%` }} />
          <span>{state.total > 0 ? `${state.done} of ${state.total} titles` : 'Asking YouTube…'}</span>
        </div>
      )}
      {!onlyOne && state.state === 'failed' && (
        <div className="yt-list-problem">
          <p>
            {state.problem === 'private'
              ? 'This playlist cannot be read. Is it private? On YouTube, set it to "Public" or "Unlisted".'
              : 'YouTube did not answer. Is the internet on? An ad blocker can also be the reason.'}
          </p>
          <button type="button" className="btn is-small" onClick={onAgain}>
            <RotateCw size={15} /> Try again
          </button>
        </div>
      )}
      {!onlyOne && list && (
        <>
          {fresh.length === 0 && <p>All videos of this playlist are here already.</p>}
          {fresh.length > 0 && fresh.length < list.videos.length && (
            <p>
              {videos(fresh.length)} new. The other {list.videos.length - fresh.length} are here already.
            </p>
          )}
          {fresh.length > 1 && (
            <label className="yt-list-all">
              <input
                type="checkbox"
                checked={chosen === fresh.length}
                onChange={() =>
                  onUnwanted(
                    fresh.map((video) => video.youtubeId),
                    chosen === fresh.length
                  )
                }
              />
              All of them
            </label>
          )}
          {fresh.length > 0 && (
            <div className="yt-list-videos" data-own-scroll>
              {fresh.map((video, index) => (
                <label key={video.youtubeId}>
                  <input
                    type="checkbox"
                    checked={!unwanted.has(video.youtubeId)}
                    onChange={() => onUnwanted([video.youtubeId], !unwanted.has(video.youtubeId))}
                  />
                  <img src={`https://i.ytimg.com/vi/${video.youtubeId}/default.jpg`} alt="" loading="lazy" referrerPolicy="no-referrer" />
                  <span className="is-cut">{video.title ?? `Video ${index + 1}`}</span>
                </label>
              ))}
            </div>
          )}
          {list.videos.length + list.leftOut >= MOST_VIDEOS && (
            <p>
              YouTube tells other apps only the first {MOST_VIDEOS} videos of a playlist. If yours is longer, add the others with their own links.
            </p>
          )}
          {list.leftOut > 0 && <p>{videos(list.leftOut)} left out: deleted, private, or not allowed in other apps.</p>}
        </>
      )}
    </div>
  );
};
