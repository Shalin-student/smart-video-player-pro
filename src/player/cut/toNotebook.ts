import type { DrawStore } from '../../draw/DrawStore';
import { getGroupBounds, PaintAction } from '../../lib/pauseCanvas';
import { measuring } from '../../draw/text';
import { lastUsedPage, Picture, Placed, placePicture, removePicture } from '../../notebook/pictures';
import { openDraft, pageOnScreen } from '../../notebook/pages';
import type { VideoItem } from '../../types/player';
import { FRAME_W, loadPoster } from '../studio/shot';
import { boardIn, nameBoard, toPicture } from './cutOut';
import { Part, WHOLE_PICTURE } from './findBoard';
import { smallCopy } from './frame';
import { looksAround } from './still';

export interface InNotebook {
  store: DrawStore;
  placed: Placed;
}

/** What a board is looked for in. */
export interface BoardPicture {
  video: VideoItem;
  frame: HTMLCanvasElement;
  /** The same moment as it is in the file, small. Null when the student mirrored, turned or enlarged the picture. */
  small: CanvasRenderingContext2D | null;
  drawing: readonly PaintAction[];
  /** Shape of the video. */
  aspect: number;
}

/** The board without the teacher and the title bar, with everything that the student drew. The whole picture, when no board is found. */
export async function wholeBoard({ video, frame, small, drawing, aspect }: BoardPicture): Promise<Part> {
  const looks = small && video.sourceType === 'local' ? await looksAround(video.id, video.duration) : null;
  const part = boardIn(small ?? smallCopy(frame), looks);
  const ids = drawing.filter((action) => action.kind !== 'eraser').map((action) => action.id);
  const ink = getGroupBounds([...drawing], ids, measuring());
  if (!ink) return part;
  const inside = (value: number) => Math.max(0, Math.min(1, value));
  const x = Math.min(part.x, inside(ink.x / FRAME_W));
  const y = Math.min(part.y, inside((ink.y / FRAME_W) * aspect));
  const right = Math.max(part.x + part.w, inside((ink.x + ink.w) / FRAME_W));
  const bottom = Math.max(part.y + part.h, inside(((ink.y + ink.h) / FRAME_W) * aspect));
  return { x, y, w: right - x, h: bottom - y };
}

/** For a video that hides its picture: its title picture, or its name. */
export async function standIn({ title, youtubeId }: VideoItem): Promise<Picture> {
  if (youtubeId) {
    const poster = loadPoster(youtubeId);
    try {
      await poster.decode();
      const canvas = document.createElement('canvas');
      canvas.width = poster.naturalWidth;
      canvas.height = poster.naturalHeight;
      canvas.getContext('2d', { alpha: false })!.drawImage(poster, 0, 0);
      // Without the black bars above and below
      return { ...toPicture(canvas, boardIn(smallCopy(canvas), null)), share: 1 };
    } catch {
      // no internet
    }
  }
  return toPicture(nameBoard(title), WHOLE_PICTURE);
}

/** Puts a picture into the notebook of its lecture, together with its second. Null when the notebook is full. */
export function toNotebook(video: VideoItem, picture: Picture, time: number, notebookOpen: boolean): InNotebook | null {
  const draft = openDraft(video.id, video.whiteboardPages);
  const { store } = draft;
  const placed = placePicture(store, picture, { videoId: video.id, time }, notebookOpen ? pageOnScreen(draft) : lastUsedPage(store.get().pages));
  if (!placed) return null;
  // The notebook opens there
  if (!notebookOpen) {
    draft.top = placed.index;
    draft.fresh = placed.id;
  }
  return { store, placed };
}

export { removePicture, toPicture };
