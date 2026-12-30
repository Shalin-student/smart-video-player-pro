import type { DrawStore } from '../../draw/DrawStore';
import type { Moment, PaintAction } from '../../lib/pauseCanvas';
import { hasBoardOf, lastUsedPage, Picture, Placed, placeBoard, removeBoard } from '../../notebook/boards';
import { openDraft, pageOnScreen } from '../../notebook/pages';
import type { VideoItem } from '../../types/player';
import { loadPoster } from '../studio/shot';
import { addDrawing, boardIn, nameBoard, toPicture, WHOLE_PICTURE } from './cutBoard';
import type { Part } from './findBoard';
import { smallCopy } from './frame';
import { looksAround } from './still';

export interface BoardShot {
  video: VideoItem;
  time: number;
  /** The picture on the screen, or null when there is none (YouTube). */
  frame: HTMLCanvasElement | null;
  /** The same moment as it is in the file, small. Null when the student mirrored, turned or enlarged the picture. */
  small: CanvasRenderingContext2D | null;
  /** What is drawn on it. */
  drawing: readonly PaintAction[];
  /** The notebook is open: the picture goes where the student is. */
  notebookOpen: boolean;
}

export interface InNotebook {
  store: DrawStore;
  placed: Placed;
  moment: Moment;
  cut: Picture;
  /** Null when nothing was cut away. */
  whole: Picture | null;
  part: Part;
  /** The real picture could not be read. */
  isStandIn: boolean;
}

/** The title picture of a YouTube video. */
async function posterOf(youtubeId: string): Promise<HTMLCanvasElement | null> {
  const poster = loadPoster(youtubeId);
  try {
    await poster.decode();
  } catch {
    return null;
  }
  const canvas = document.createElement('canvas');
  canvas.width = poster.naturalWidth;
  canvas.height = poster.naturalHeight;
  canvas.getContext('2d', { alpha: false })!.drawImage(poster, 0, 0);
  return canvas;
}

async function cutOut({ video, frame, small, drawing }: BoardShot): Promise<Pick<InNotebook, 'cut' | 'whole' | 'part' | 'isStandIn'>> {
  if (frame) {
    try {
      const looks = small && video.sourceType === 'local' ? await looksAround(video.id, video.duration) : null;
      const part = addDrawing(frame, drawing, boardIn(small ?? smallCopy(frame), looks));
      const isWhole = part.w > 0.99 && part.h > 0.99;
      return { cut: toPicture(frame, part), whole: isWhole ? null : toPicture(frame, WHOLE_PICTURE), part, isStandIn: false };
    } catch {
      // A video from another website: its picture may be shown, but not read
    }
  }
  const poster = video.youtubeId ? await posterOf(video.youtubeId) : null;
  if (poster) {
    const part = boardIn(smallCopy(poster), null);
    return { cut: toPicture(poster, part), whole: null, part: WHOLE_PICTURE, isStandIn: true };
  }
  return { cut: toPicture(nameBoard(video.title), WHOLE_PICTURE), whole: null, part: WHOLE_PICTURE, isStandIn: true };
}

/** Cuts out the board and puts it into the notebook of the lecture, with its second. */
export async function toNotebook(shot: BoardShot): Promise<InNotebook | 'full' | 'there'> {
  const { video, time } = shot;
  const moment: Moment = { videoId: video.id, time };
  const draft = openDraft(video.id, video.whiteboardPages);
  const { store } = draft;
  if (shot.drawing.length === 0 && hasBoardOf(store.get().pages, moment)) return 'there';
  const picture = await cutOut(shot);
  const { pages } = store.get();
  const placed = placeBoard(store, picture.cut, moment, shot.notebookOpen ? pageOnScreen(draft) : lastUsedPage(pages));
  if (!placed) return 'full';
  // The notebook opens there
  if (!shot.notebookOpen) {
    draft.top = placed.index;
    draft.fresh = placed.id;
  }
  return { ...picture, store, placed, moment };
}

/** Shows the other version of the picture: only the board, or everything. */
export function swapPicture({ store, placed, moment }: InNotebook, picture: Picture): Placed {
  removeBoard(store, placed);
  // Its own page is still there, unless it was made for this picture
  const from = Math.min(placed.index, store.get().pages.length - 1);
  return placeBoard(store, picture, moment, from) ?? placed;
}

export { removeBoard };
