import type { Playlist, VideoItem } from '../types/player';
import type { Lecture } from './wire';

/** Names of the same lecture are written in different ways: `01_Ratio & Proportion` is `01 ratio proportion`. */
const plain = (title: string) =>
  title
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .trim();

/** Two copies of one video can differ by a moment. More than this is another video, or a part was cut out. */
export const SAME_LENGTH_S = 1.5;

/** How many seconds longer the video of the student is. Zero as long as one of the two lengths is not known. */
export const lengthGap = (video: Pick<VideoItem, 'duration'>, lecture: Lecture): number =>
  video.duration > 0 && lecture.duration > 0 ? video.duration - lecture.duration : 0;

/** `length`: only the name is the same. `guess`: only the length is the same. */
export type Fit = 'sure' | 'length' | 'guess';

export function fitOf(video: VideoItem, lecture: Lecture): Fit | null {
  if (lecture.kind === 'youtube') return video.sourceType === 'youtube' && video.youtubeId === lecture.key ? 'sure' : null;
  if (lecture.kind === 'link') return video.src === lecture.key && video.sourceType !== 'local' ? 'sure' : null;
  if (video.sourceType !== 'local') return null;
  if (lecture.size && video.fileSize === lecture.size) return 'sure';
  const isNear = Math.abs(lengthGap(video, lecture)) <= SAME_LENGTH_S;
  if (plain(video.title) === plain(lecture.title)) return isNear ? 'sure' : 'length';
  return isNear && video.duration > 60 && lecture.duration > 60 && Math.abs(lengthGap(video, lecture)) < 0.3 ? 'guess' : null;
}

export interface Found {
  playlistId: string;
  video: VideoItem;
  fit: Fit;
}
const WORTH: Record<Fit, number> = { sure: 4, length: 2, guess: 1 };

/** The lecture of a friend in the library of this student. The best one, when there are several. */
export function findLecture(playlists: Playlist[], lecture: Lecture, activeId?: string): Found | null {
  let best: Found | null = null;
  let most = 0;
  for (const { id: playlistId, videos } of playlists)
    for (const video of videos) {
      const fit = fitOf(video, lecture);
      if (!fit) continue;
      const worth = WORTH[fit] + (video.id === activeId ? 0.5 : 0) + (video.isEphemeral ? 0 : 0.25);
      if (worth > most) {
        most = worth;
        best = { playlistId, video, fit };
      }
    }
  return best;
}

/** What the others have to know to find this lecture on their devices. */
export function lectureOf(video: VideoItem): Lecture {
  const { title, duration, youtubeId, sourceType, src, fileSize } = video;
  if (sourceType === 'youtube' && youtubeId) return { kind: 'youtube', key: youtubeId, title, duration };
  if (sourceType !== 'local' && /^https?:\/\//i.test(src)) return { kind: 'link', key: src, title, duration };
  return { kind: 'file', key: '', title, duration, ...(fileSize ? { size: fileSize } : {}) };
}
