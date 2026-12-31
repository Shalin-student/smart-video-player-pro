import React, { useMemo, useState } from 'react';
import { playlistIn, videoLink } from '../../lib/youtubePlaylist';
import { normalizeExternalMediaUrl } from '../../utils/format';
import { useYouTubeLists } from './useYouTubeLists';
import { YouTubeListCard } from './YouTubeListCard';

export interface WebVideo {
  url: string;
  title: string;
  youtubeId?: string;
  thumbnailUrl?: string;
}

interface LinkImportProps {
  /** For example the YouTube playlist that the chosen playlist was made from. */
  initialLinks: string;
  /** YouTube videos that are in the chosen playlist already. */
  there: Set<string>;
  onAdd: (videos: WebVideo[], from: { listId?: string; listName?: string }) => void;
}

/** Adds videos from links: one video, many videos, or a whole YouTube playlist. */
export const LinkImport: React.FC<LinkImportProps> = ({ initialLinks, there, onAdd }) => {
  const [links, setLinks] = useState(initialLinks);
  const [title, setTitle] = useState('');
  const [unwanted, setUnwanted] = useState<Set<string>>(new Set());
  /** Playlists from which only the one video of the link is wanted. */
  const [single, setSingle] = useState<Set<string>>(new Set());

  const lines = useMemo(
    () =>
      links
        .split(/\s*\n\s*|\s+(?=https?:)/)
        .filter(Boolean)
        .map((line) => ({ list: playlistIn(line), video: normalizeExternalMediaUrl(line, 'video') })),
    [links]
  );
  const listIds = [...new Set(lines.map((line) => line.list).filter((id) => id !== null))];
  const lists = useYouTubeLists(listIds);

  const videos: WebVideo[] = [];
  const taken = new Set(there);
  const add = (video: WebVideo) => {
    if (video.youtubeId && taken.has(video.youtubeId)) return;
    if (video.youtubeId) taken.add(video.youtubeId);
    videos.push(video);
  };
  let waiting = false;
  for (const { list, video } of lines) {
    if (list && !(video && single.has(list))) {
      const now = lists.of(list);
      if (now.state === 'reading') waiting = true;
      if (now.state !== 'ready') continue;
      for (const { youtubeId, title: name } of now.list.videos)
        if (!unwanted.has(youtubeId))
          add({
            url: videoLink(youtubeId),
            title: name ?? `YouTube Video (${youtubeId})`,
            youtubeId,
            thumbnailUrl: `https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg`,
          });
    } else if (video) add({ url: video.url, title: video.suggestedTitle, youtubeId: video.youtubeId, thumbnailUrl: video.thumbnailUrl });
  }
  const whole = listIds.filter((id) => !single.has(id));

  const submit = () => {
    if (videos.length === 0 || waiting) return;
    const own = whole.length === 0 ? title.trim() : '';
    const only = whole.length === 1 ? lists.of(whole[0]) : null;
    onAdd(
      videos.map((video, i) => ({ ...video, title: own ? (videos.length > 1 ? `${own} ${i + 1}` : own) : video.title })),
      { listId: whole.length === 1 ? whole[0] : undefined, listName: only?.state === 'ready' ? (only.list.name ?? undefined) : undefined }
    );
  };

  return (
    <form
      className="import"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <label className="field-label">
        Links, one in each line
        <textarea
          className="field"
          rows={listIds.length > 0 ? 2 : 3}
          data-autofocus
          placeholder={'A video or a whole playlist:\nhttps://www.youtube.com/playlist?list=…'}
          value={links}
          onChange={(event) => setLinks(event.target.value)}
        />
      </label>
      {listIds.map((id) => (
        <YouTubeListCard
          key={id}
          state={lists.of(id)}
          onlyOne={lines.some((line) => line.list === id && line.video) ? single.has(id) : null}
          onOnlyOne={(only) =>
            setSingle((all) => {
              const next = new Set(all);
              if (only) next.add(id);
              else next.delete(id);
              return next;
            })
          }
          there={there}
          unwanted={unwanted}
          onUnwanted={(ids, no) =>
            setUnwanted((all) => {
              const next = new Set(all);
              for (const video of ids) {
                if (no) next.add(video);
                else next.delete(video);
              }
              return next;
            })
          }
          onAgain={() => lists.again(id)}
        />
      ))}
      {whole.length === 0 && (
        <label className="field-label">
          Title (optional)
          <input className="field" value={title} onChange={(event) => setTitle(event.target.value)} />
        </label>
      )}
      {lines.length > 0 && listIds.length === 0 && videos.length === 0 && (
        <p className="problem" role="alert">
          {lines.some((line) => line.video)
            ? 'This video is in the playlist already.'
            : 'This is no link to a video. Use a YouTube link, or a direct link (.mp4, .webm, Google Drive, Dropbox).'}
        </p>
      )}
      <button type="submit" className="btn is-yellow import-submit" disabled={videos.length === 0 || waiting}>
        {waiting ? 'One moment…' : videos.length > 1 ? `Add ${videos.length} videos` : 'Add video'}
      </button>
    </form>
  );
};
