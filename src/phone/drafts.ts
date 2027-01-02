import type { WhiteboardPage } from '../types/player';

/**
 * A notebook that the student has not saved yet. A browser asks before it closes the page. Android asks nobody: it closes apps
 * whenever it needs their memory. So in the app, these are kept too (safe.ts).
 */
export interface KeptDraft {
  videoId: string;
  pages: WhiteboardPage[];
  top: number;
  zoom: number;
}

/** From the last time, until the notebook of its lecture is opened. */
export const waitingDrafts = new Map<string, KeptDraft>();

let collect = (): KeptDraft[] => [];
/** The notebook is loaded only when it is needed. From then on, it knows what is not saved. */
export function onCollectDrafts(how: () => KeptDraft[]): void {
  collect = how;
}
export const unsavedDrafts = () => [...collect(), ...waitingDrafts.values()];
