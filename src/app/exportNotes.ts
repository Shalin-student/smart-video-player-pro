import type { PdfCaptureItem } from '../lib/pdfExport';
import { PdfQueueItem, PlayerAppState } from '../types/player';

type NewPage = Omit<PdfQueueItem, 'id' | 'videoId' | 'playlistId' | 'createdAt'>;

/** One landscape PDF with everything of the open lecture, in the order in which it was made. Returns the number of pages. */
export async function exportLectureNotes(state: PlayerAppState, extraPages: NewPage[] = []): Promise<number | null> {
  const playlist = state.playlists.find((p) => p.id === state.activePlaylistId);
  const video = playlist?.videos.find((v) => v.id === state.activeVideoId);
  if (!playlist || !video) return null;
  const { downloadStudyPdf, normalizeImageToJpeg } = await import('../lib/pdfExport');

  const queued = state.pdfQueue.filter((page) => page.videoId === video.id);
  const entries = [
    ...[...queued, ...extraPages].map((page, i) => ({
      id: `page-${i}`,
      label: page.label || `Slide ${i + 1}`,
      note: page.note,
      image: page.jpegDataUrl,
    })),
    ...state.bookmarks
      .filter((mark) => mark.videoId === video.id)
      .map((mark, i) => ({ id: mark.id, label: mark.title || `Note ${i + 1}`, note: mark.note || mark.title, image: mark.thumbnail })),
  ];
  if (entries.length === 0) return 0;

  const captures: PdfCaptureItem[] = [];
  const textOnly: string[] = [];
  for (const { id, label, note, image } of entries) {
    const jpeg = image ? await normalizeImageToJpeg(image, 1600) : null;
    if (jpeg) captures.push({ id, label, note, jpegDataUrl: jpeg.jpegDataUrl, width: jpeg.width, height: jpeg.height });
    else if (note) textOnly.push(note);
  }
  downloadStudyPdf({ videoTitle: video.title, playlistName: playlist.name, noteText: textOnly.join('\n\n'), captures });
  return entries.length;
}
