import { addressOfFile, knownSeconds } from '../phone/files';

export function formatTime(seconds: number, showMs = false): string {
  if (!Number.isFinite(seconds) || seconds < 0) return showMs ? '00:00.000' : '0:00';
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  const ms = Math.floor((seconds - Math.floor(seconds)) * 1000);

  const pad = (n: number, len = 2) => String(n).padStart(len, '0');
  const base = hrs > 0 ? `${hrs}:${pad(mins)}:${pad(secs)}` : `${mins}:${pad(secs)}`;
  return showMs ? `${base}.${pad(ms, 3)}` : base;
}

export function formatDurationHuman(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0m';
  const totalMins = Math.round(seconds / 60);
  if (totalMins < 1) return `${Math.max(1, Math.round(seconds))}s`;
  const hrs = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  if (hrs === 0) return `${mins}m`;
  return mins === 0 ? `${hrs}h` : `${hrs}h ${mins}m`;
}

export function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx++;
  }
  return `${val.toFixed(val >= 100 ? 0 : 1)} ${units[idx]}`;
}

export function naturalCompare(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
}

/** The order of a course on the disk, folder by folder. A path is, for example, `Chapter 2/01 Ratio.mp4`. */
export function comparePaths(a: string, b: string): number {
  const one = a.split('/');
  const two = b.split('/');
  for (let i = 0; i < Math.min(one.length, two.length); i++) {
    const order = naturalCompare(one[i], two[i]);
    if (order !== 0) return order;
  }
  return one.length - two.length;
}

// Extracts an explicit leading video number (e.g. "003 - SSC CGL..." -> badge: "003", cleanTitle: "SSC CGL...")
// so the sidebar never duplicates numbers like "03 003 - ..."!
export function extractLeadingVideoNumber(rawTitle: string): {
  badge: string;
  numericValue: number | null;
  cleanTitle: string;
  hasExplicitNumber: boolean;
} {
  const trimmed = rawTitle.trim();
  const match = trimmed.match(/^(\d{1,4})(?:\s*[-–—._:)|]+\s*|\s+)(.+)$/);
  if (match && match[2].trim().length > 0) {
    return {
      badge: match[1],
      numericValue: parseInt(match[1], 10),
      cleanTitle: match[2].trim(),
      hasExplicitNumber: true,
    };
  }
  return {
    badge: '',
    numericValue: null,
    cleanTitle: trimmed,
    hasExplicitNumber: false,
  };
}

// Returns the single clean number badge + display title for a video in the sidebar & collapsed mini-rail
export function getVideoDisplayMeta(
  title: string,
  index: number
): { badge: string; cleanTitle: string; hasExplicitNumber: boolean } {
  const parsed = extractLeadingVideoNumber(title);
  if (parsed.hasExplicitNumber) {
    return {
      badge: parsed.badge,
      cleanTitle: parsed.cleanTitle,
      hasExplicitNumber: true,
    };
  }
  return {
    badge: String(index + 1).padStart(2, '0'),
    cleanTitle: parsed.cleanTitle || title,
    hasExplicitNumber: false,
  };
}

// Smart file ordering:
// - Files that already have leading numbers (e.g. 001, 002, 003) are ordered by their numbers.
// - Random-named files (no leading numbers) strictly preserve the user's exact selection order!
export function sortLocalFilesSmart<T extends { name: string }>(files: T[]): T[] {
  const indexed = files.map((item, idx) => {
    const parsed = extractLeadingVideoNumber(stripExtension(item.name));
    return { item, idx, parsed };
  });

  const anyNumbered = indexed.some((x) => x.parsed.hasExplicitNumber);
  if (!anyNumbered) {
    // Pure random names -> preserve exact user selection order (1st selected stays 1st)
    return files.slice();
  }

  const allNumbered = indexed.every((x) => x.parsed.hasExplicitNumber);
  if (allNumbered) {
    // All numbered -> sort cleanly by user-given number
    return indexed
      .sort((a, b) => {
        const diff = (a.parsed.numericValue ?? 0) - (b.parsed.numericValue ?? 0);
        return diff !== 0 ? diff : naturalCompare(a.item.name, b.item.name);
      })
      .map((x) => x.item);
  }

  // Mixed selection: keep unnumbered files in exact selection order, sort numbered slots numerically
  const numberedSorted = indexed
    .filter((x) => x.parsed.hasExplicitNumber)
    .sort((a, b) => {
      const diff = (a.parsed.numericValue ?? 0) - (b.parsed.numericValue ?? 0);
      return diff !== 0 ? diff : naturalCompare(a.item.name, b.item.name);
    });
  let numCursor = 0;
  return indexed.map((entry) =>
    entry.parsed.hasExplicitNumber ? numberedSorted[numCursor++].item : entry.item
  );
}

export function toLocalDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseYouTubeUrl(url: string): { videoId?: string; playlistId?: string } | null {
  try {
    const trimmed = url.trim();
    if (!trimmed) return null;
    // Allow pasting a raw 11-character YouTube video ID directly
    if (/^[A-Za-z0-9_-]{11}$/.test(trimmed)) {
      return { videoId: trimmed };
    }
    const u = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
    const host = u.hostname.replace(/^(www|m|music)\./, '').toLowerCase();
    if (host === 'youtu.be') {
      const videoId = u.pathname.slice(1).split('/')[0];
      const playlistId = u.searchParams.get('list') || undefined;
      return videoId ? { videoId, playlistId } : null;
    }
    if (host.endsWith('youtube.com') || host === 'youtube-nocookie.com') {
      const playlistId = u.searchParams.get('list') || undefined;
      if (u.pathname === '/watch') {
        const videoId = u.searchParams.get('v') || undefined;
        return videoId || playlistId ? { videoId, playlistId } : null;
      }
      const embedMatch = u.pathname.match(/^\/(embed|shorts|live|v)\/([^/?]+)/);
      if (embedMatch) {
        return { videoId: embedMatch[2], playlistId };
      }
      if (playlistId) return { playlistId };
    }
  } catch {
    // ignore invalid URL
  }
  return null;
}

const VIDEO_EXTS = /\.(mp4|webm|ogv|ogg|mkv|mov|m4v|avi|3gp)$/i;
const SUB_EXTS = /\.(srt|vtt)$/i;

/**
 * What a system puts next to the real files: notes of a Mac about every video (`._01 Ratio.mp4`), half downloads
 * and the trash of a phone (`.pending-…`, `.trashed-…`), the trash of a USB stick.
 */
export const isHidden = (name: string): boolean => /^(\.|\$recycle\.bin$|system volume information$)/i.test(name);
const isInSight = ({ name, webkitRelativePath: path }: File) => !(path ? path.split('/').slice(1) : [name]).some(isHidden);

export function isVideoFile(file: File): boolean {
  return (file.type.startsWith('video/') || VIDEO_EXTS.test(file.name)) && isInSight(file);
}

export function isSubtitleFile(file: File): boolean {
  return SUB_EXTS.test(file.name) && isInSight(file);
}

export interface NormalizedExternalMedia {
  kind: 'youtube' | 'video' | 'image';
  url: string;
  youtubeId?: string;
  suggestedTitle: string;
  thumbnailUrl?: string;
  provider: 'youtube' | 'gdrive' | 'dropbox' | 'github' | 'direct';
}

export function normalizeExternalMediaUrl(
  rawInput: string,
  expected: 'video' | 'image' = 'video'
): NormalizedExternalMedia | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('data:image/')) {
    return {
      kind: 'image',
      url: trimmed,
      suggestedTitle: 'Uploaded Image',
      thumbnailUrl: trimmed,
      provider: 'direct',
    };
  }

  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let u: URL;
  try {
    u = new URL(withProto);
  } catch {
    return null;
  }

  // 1. YouTube (all formats: watch, youtu.be, shorts, live, embed)
  if (expected === 'video') {
    const yt = parseYouTubeUrl(u.href);
    if (yt?.videoId) {
      return {
        kind: 'youtube',
        url: u.href,
        youtubeId: yt.videoId,
        suggestedTitle: `YouTube Video (${yt.videoId})`,
        thumbnailUrl: `https://i.ytimg.com/vi/${yt.videoId}/hqdefault.jpg`,
        provider: 'youtube',
      };
    }
  }

  const host = u.hostname.replace(/^www\./, '').toLowerCase();

  // 2. Google Drive share links -> direct stream / high-res image endpoint
  if (host === 'drive.google.com') {
    const fileMatch = u.pathname.match(/\/file\/d\/([^/]+)/);
    const id = fileMatch?.[1] || u.searchParams.get('id');
    if (id) {
      const directUrl =
        expected === 'image'
          ? `https://lh3.googleusercontent.com/d/${id}=w1200`
          : `https://drive.google.com/uc?export=download&id=${id}`;
      return {
        kind: expected,
        url: directUrl,
        suggestedTitle: `Google Drive ${expected === 'image' ? 'Image' : 'Video'} (${id.slice(0, 6)})`,
        thumbnailUrl: expected === 'image' ? directUrl : undefined,
        provider: 'gdrive',
      };
    }
  }

  // 3. Dropbox share links -> raw=1 direct file
  if (host.endsWith('dropbox.com')) {
    u.searchParams.delete('dl');
    u.searchParams.set('raw', '1');
    const name = decodeURIComponent(u.pathname.split('/').pop() || '');
    const title = stripExtension(name).replace(/[-_]+/g, ' ').trim() || 'Dropbox Media';
    return {
      kind: expected,
      url: u.href,
      suggestedTitle: title,
      thumbnailUrl: expected === 'image' ? u.href : undefined,
      provider: 'dropbox',
    };
  }

  // 4. GitHub blob links -> raw.githubusercontent.com
  if (host === 'github.com' && u.pathname.includes('/blob/')) {
    const rawPath = u.pathname.replace('/blob/', '/');
    const rawUrl = `https://raw.githubusercontent.com${rawPath}`;
    const name = decodeURIComponent(rawPath.split('/').pop() || '');
    const title = stripExtension(name).replace(/[-_]+/g, ' ').trim() || 'GitHub Media';
    return {
      kind: expected,
      url: rawUrl,
      suggestedTitle: title,
      thumbnailUrl: expected === 'image' ? rawUrl : undefined,
      provider: 'github',
    };
  }

  // 5. Direct HTTP(S) media URL — derive clean readable title from filename
  const lastSeg = decodeURIComponent(u.pathname.split('/').filter(Boolean).pop() || '');
  const cleanTitle =
    stripExtension(lastSeg).replace(/[-_+]+/g, ' ').replace(/\s+/g, ' ').trim() ||
    `${host} ${expected === 'image' ? 'Image' : 'Video'}`;

  return {
    kind: expected,
    url: u.href,
    suggestedTitle: cleanTitle,
    thumbnailUrl: expected === 'image' ? u.href : undefined,
    provider: 'direct',
  };
}

export function stripExtension(name: string): string {
  return name.replace(/\.[^/.]+$/, '');
}

export function generateId(prefix = 'id'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

// Lightweight offscreen metadata probe so locally imported videos display accurate mm:ss duration immediately
export function probeVideoDuration(src: string): Promise<number> {
  return new Promise((resolve) => {
    if (typeof document === 'undefined' || !src) {
      resolve(0);
      return;
    }
    const v = document.createElement('video');
    v.preload = 'metadata';
    v.muted = true;
    const finish = (dur: number) => {
      v.onloadedmetadata = null;
      v.onerror = null;
      v.removeAttribute('src');
      try {
        v.load();
      } catch {
        // ignore
      }
      resolve(Number.isFinite(dur) && dur > 0 ? dur : 0);
    };
    const timer = window.setTimeout(() => finish(0), 3500);
    v.onloadedmetadata = () => {
      window.clearTimeout(timer);
      finish(v.duration);
    };
    v.onerror = () => {
      window.clearTimeout(timer);
      finish(0);
    };
    v.src = src;
  });
}

// Concurrency-limited batch duration probing (prevents tab freeze on 150-video folder imports)
export async function probeVideoDurationsPooled(
  items: { id: string; src: string }[],
  onResult: (id: string, duration: number) => void,
  concurrency = 3
): Promise<void> {
  let cursor = 0;
  const worker = async () => {
    while (cursor < items.length) {
      const idx = cursor++;
      const item = items[idx];
      const dur = await probeVideoDuration(item.src);
      if (dur > 0) onResult(item.id, dur);
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, () => worker()));
}

// Concurrency-limited batch duration probing from File objects that creates & IMMEDIATELY revokes
// short-lived object URLs so zero unused blob: URLs remain in memory across 150GB+ playlists!
export async function probeFileDurationsPooled(
  items: { id: string; file: File }[],
  onResult: (id: string, duration: number) => void,
  concurrency = 3
): Promise<void> {
  if (items.length === 0 || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return;
  }
  let cursor = 0;
  const worker = async () => {
    while (cursor < items.length) {
      const idx = cursor++;
      const item = items[idx];
      let tempUrl = '';
      try {
        const known = knownSeconds(item.file);
        if (!known) tempUrl = addressOfFile(item.file);
        const dur = known || (await probeVideoDuration(tempUrl));
        if (dur > 0) onResult(item.id, dur);
      } catch {
        // ignore unreadable metadata
      } finally {
        if (tempUrl) {
          try {
            URL.revokeObjectURL(tempUrl);
          } catch {
            // ignore
          }
        }
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, () => worker()));
}

// Resizes & compresses a local image file to a lightweight WebP/JPEG data URL for IndexedDB persistence
export function compressImageFileToDataUrl(
  file: File,
  maxWidth = 720,
  quality = 0.84
): Promise<string | null> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onerror = () => resolve(null);
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => resolve(null);
      img.onload = () => {
        const scale = img.naturalWidth > maxWidth ? maxWidth / img.naturalWidth : 1;
        const w = Math.max(1, Math.round(img.naturalWidth * scale));
        const h = Math.max(1, Math.round(img.naturalHeight * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        try {
          const webp = canvas.toDataURL('image/webp', quality);
          resolve(webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/jpeg', quality));
        } catch {
          resolve(null);
        }
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}
