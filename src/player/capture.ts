import { formatTime } from '../utils/format';

export function downloadUrl(url: string, name: string): void {
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
}

export function fileNamePart(title: string, max = 40): string {
  return (
    title
      .replace(/[^\p{L}\p{N}-]+/gu, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, max) || 'lecture'
  );
}

/** Picture of the frame on screen, or undefined when the video cannot be read. */
export function captureFrame(el: HTMLVideoElement | null, maxWidth: number, type: 'image/jpeg' | 'image/png'): string | undefined {
  if (!el || el.videoWidth === 0) return undefined;
  try {
    const scale = Math.min(1, maxWidth / el.videoWidth);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(el.videoWidth * scale);
    canvas.height = Math.round(el.videoHeight * scale);
    canvas.getContext('2d')?.drawImage(el, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL(type, 0.84);
  } catch {
    return undefined; // a video from another website
  }
}

export const youTubePoster = (youtubeId: string) => `https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg`;

/** YouTube frames cannot be read, so the picture shows the poster with the time on it. */
export function captureYouTubePoster(youtubeId: string, time: number): Promise<string | null> {
  return new Promise((resolve) => {
    const poster = new Image();
    poster.crossOrigin = 'anonymous';
    poster.onerror = () => resolve(null);
    poster.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = poster.naturalWidth || 1280;
        canvas.height = poster.naturalHeight || 720;
        const ctx = canvas.getContext('2d')!;
        ctx.drawImage(poster, 0, 0, canvas.width, canvas.height);
        ctx.fillStyle = 'rgba(10,12,18,0.78)';
        ctx.fillRect(14, 14, 210, 28);
        ctx.fillStyle = '#ffe033';
        ctx.font = 'bold 14px sans-serif';
        ctx.fillText(`SNAPSHOT @ ${formatTime(time)}`, 22, 33);
        resolve(canvas.toDataURL('image/png'));
      } catch {
        resolve(null);
      }
    };
    poster.src = youTubePoster(youtubeId);
  });
}
