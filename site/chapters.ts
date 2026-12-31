/** The front page as a lecture: its chapters, and how long each one takes to read. */
export const CHAPTERS = [
  { id: 'start', name: 'Start', seconds: 25 },
  { id: 'speed', name: 'Smart speed', seconds: 45 },
  { id: 'draw', name: 'Draw on the video', seconds: 35 },
  { id: 'cut', name: 'Cut the board', seconds: 35 },
  { id: 'sky', name: 'Your library is a sky', seconds: 30 },
  { id: 'way', name: 'Jigyasu to GOD', seconds: 45 },
  { id: 'youtube', name: 'YouTube playlists', seconds: 30 },
  { id: 'together', name: 'Watch together', seconds: 40 },
  { id: 'looks', name: 'Real pictures', seconds: 35 },
  { id: 'more', name: 'The small things', seconds: 40 },
  { id: 'yours', name: 'Only yours', seconds: 25 },
  { id: 'maker', name: 'Who made this', seconds: 40 },
  { id: 'questions', name: 'Questions', seconds: 45 },
] as const;
export type ChapterId = (typeof CHAPTERS)[number]['id'];

export const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
