import { Playlist, StudyPlanItem, VideoItem } from '../types/player';
import { generateId, toLocalDateKey } from '../utils/format';
import { parseLocalDateKey } from './playlistAnalytics';

/** The plan as it really is: finished lectures are done, old ones are missed, deleted lectures are gone. */
export function currentPlan(plan: StudyPlanItem[], playlists: Playlist[], today: string): StudyPlanItem[] {
  const lectures = new Map<string, { playlist: Playlist; video: VideoItem }>();
  for (const playlist of playlists) for (const video of playlist.videos) lectures.set(video.id, { playlist, video });
  return plan.flatMap((item) => {
    const found = lectures.get(item.videoId);
    if (!found) return [];
    const { playlist, video } = found;
    let status = item.status;
    if (video.completed) status = 'completed';
    else if (status !== 'completed' && item.date < today) status = 'missed';
    else if (status === 'missed') status = 'scheduled'; // moved to a later day
    if (status === 'scheduled' && item.date === today && video.lastPosition > 5) status = 'in_progress';
    return [{ ...item, playlistId: playlist.id, playlistName: playlist.name, videoTitle: video.title, status }];
  });
}

export interface Spread {
  /** YYYY-MM-DD */
  start: string;
  perDay: number;
  /** Study days of the week, Sunday first. */
  weekdays: boolean[];
}

const addDays = (key: string, days: number) => {
  const date = parseLocalDateKey(key);
  return toLocalDateKey(new Date(date.getFullYear(), date.getMonth(), date.getDate() + days));
};

/** The day of each of `count` lectures. Days that are not study days are left out. */
export function spreadDays(count: number, { start, perDay, weekdays }: Spread): string[] {
  const days: string[] = [];
  if (!weekdays.some(Boolean) || perDay < 1) return days;
  for (let i = 0; days.length < count; i++) {
    const key = addDays(start, i);
    if (!weekdays[parseLocalDateKey(key).getDay()]) continue;
    for (let n = 0; n < perDay && days.length < count; n++) days.push(key);
  }
  return days;
}

/** How many lectures a day are needed to finish on `end`. 0 when there is no study day before it. */
export function neededPerDay(count: number, start: string, end: string, weekdays: boolean[]): number {
  let studyDays = 0;
  for (let key = start; key <= end; key = addDays(key, 1)) if (weekdays[parseLocalDateKey(key).getDay()]) studyDays += 1;
  return studyDays === 0 ? 0 : Math.ceil(count / studyDays);
}

/** Lectures of a playlist that are not finished and not planned for today or later. */
export function unplannedLectures(playlist: Playlist, plan: StudyPlanItem[], today: string): VideoItem[] {
  const planned = new Set(plan.filter((item) => item.date >= today).map((item) => item.videoId));
  return playlist.videos.filter((video) => !video.completed && !planned.has(video.id));
}

export const planItem = (playlist: Playlist, video: VideoItem, date: string, note?: string): StudyPlanItem => ({
  id: generateId('plan'),
  date,
  playlistId: playlist.id,
  videoId: video.id,
  videoTitle: video.title,
  playlistName: playlist.name,
  status: 'scheduled',
  note: note?.trim() || undefined,
});
