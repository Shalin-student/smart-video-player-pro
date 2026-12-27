import { Bookmark, Flashcard, Playlist, SubtitleCue } from '../types/player';
import { formatDurationHuman, formatTime, generateId } from './format';

function parseTimestamp(raw: string): number {
  const cleaned = raw.trim().replace(',', '.');
  const parts = cleaned.split(':');
  if (parts.length === 3) {
    const h = parseFloat(parts[0]) || 0;
    const m = parseFloat(parts[1]) || 0;
    const s = parseFloat(parts[2]) || 0;
    return h * 3600 + m * 60 + s;
  }
  if (parts.length === 2) {
    const m = parseFloat(parts[0]) || 0;
    const s = parseFloat(parts[1]) || 0;
    return m * 60 + s;
  }
  return parseFloat(cleaned) || 0;
}

function decodeSubtitleEntities(raw: string): string {
  return raw
    .replace(/&nbsp;/gi, ' ')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&');
}

function cleanCueLineText(raw: string): string {
  // 1. Strip inline WebVTT karaoke word timestamps like <00:01:02.340> or <01:02.340>
  // 2. Strip WebVTT / SRT formatting & class tags like <c.colorE5E5E5>, </c>, <v Speaker>, <i>, <b>, <u>, <font ...>
  //    while preserving genuine math expressions like `a < b && c > d`
  const withoutTags = raw
    .replace(/<\d{1,2}:\d{2}(?::\d{2})?[.,]\d{1,3}>/g, '')
    .replace(/<\/?(?:i|b|u|em|strong|font|c|v|lang|ruby|rt)(?:\.[^\s>]+)?(?:\s+[^>]*)?>/gi, '');
  return decodeSubtitleEntities(withoutTags)
    .replace(/[ \t]+/g, ' ')
    .trim();
}

export function parseSubtitleText(content: string): SubtitleCue[] {
  const normalized = content
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .trim();

  const blocks = normalized.split(/\n{2,}/);
  const rawCues: { start: number; end: number; lines: string[] }[] = [];

  for (const block of blocks) {
    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
    if (lines.length === 0) continue;
    const timeLineIdx = lines.findIndex((line) => line.includes('-->'));
    if (timeLineIdx === -1) continue;
    if (timeLineIdx === 0 && (lines[0].startsWith('WEBVTT') || lines[0].startsWith('NOTE') || lines[0].startsWith('STYLE'))) {
      continue;
    }

    const timeLine = lines[timeLineIdx];
    const [rawStart, rawEndRest] = timeLine.split('-->');
    if (!rawStart || !rawEndRest) continue;

    const rawEnd = rawEndRest.trim().split(/\s+/)[0];
    const start = parseTimestamp(rawStart);
    const end = parseTimestamp(rawEnd);
    const cleanedLines = lines
      .slice(timeLineIdx + 1)
      .map(cleanCueLineText)
      .filter(Boolean);

    if (cleanedLines.length > 0 && end > start) {
      rawCues.push({ start, end, lines: cleanedLines });
    }
  }

  rawCues.sort((a, b) => a.start - b.start || a.end - b.end);

  // Deduplicate YouTube / yt-dlp roll-up WebVTT artifacts:
  // 1. Drop < 45ms freeze-frame transition cues that merely repeat the previous or next line.
  // 2. Strip repeated carry-over top lines in 2-line YouTube auto-captions so lines aren't read/counted twice.
  const cues: SubtitleCue[] = [];
  let prevLastLine = '';
  let prevEnd = -999;

  for (let i = 0; i < rawCues.length; i++) {
    const cur = rawCues[i];
    const dur = cur.end - cur.start;
    const joined = cur.lines.join('\n');
    const next = rawCues[i + 1];

    if (
      dur <= 0.045 &&
      ((prevLastLine && joined === prevLastLine) ||
        (next && next.lines[0] === joined && Math.abs(next.start - cur.end) < 0.05))
    ) {
      continue;
    }

    let finalLines = cur.lines;
    if (
      finalLines.length >= 2 &&
      prevLastLine &&
      cur.start - prevEnd < 2.5 &&
      finalLines[0].toLowerCase() === prevLastLine.toLowerCase()
    ) {
      finalLines = finalLines.slice(1);
    }

    const text = finalLines.join('\n').trim();
    if (!text) continue;

    // Merge consecutive identical-text cues separated by <= 50ms
    const lastCue = cues[cues.length - 1];
    if (lastCue && lastCue.text === text && cur.start - lastCue.end <= 0.05) {
      lastCue.end = Math.max(lastCue.end, cur.end);
    } else {
      cues.push({
        id: generateId('cue'),
        start: cur.start,
        end: cur.end,
        text,
      });
    }

    prevLastLine = cur.lines[cur.lines.length - 1] ?? '';
    prevEnd = cur.end;
  }

  return cues;
}

// Overlap-safe cue lookup: finds upper bound via binary search, then scans backwards for active cues
export function findActiveCue(
  cues: SubtitleCue[],
  currentTime: number,
  timeOffset = 0
): SubtitleCue | null {
  if (cues.length === 0) return null;
  const adjusted = currentTime - timeOffset;
  let lo = 0;
  let hi = cues.length - 1;
  let candidate = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (cues[mid].start <= adjusted) {
      candidate = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  for (let i = candidate; i >= 0; i--) {
    const cue = cues[i];
    if (adjusted >= cue.start && adjusted <= cue.end) {
      return cue;
    }
    if (adjusted - cue.start > 30) break;
  }
  return null;
}

// O(log N) lookahead for the next upcoming subtitle cue after currentTime (drives Smart Adaptive anticipation!)
export function findNextCue(
  cues: SubtitleCue[],
  currentTime: number,
  timeOffset = 0
): SubtitleCue | null {
  if (cues.length === 0) return null;
  const adjusted = currentTime - timeOffset;
  let lo = 0;
  let hi = cues.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (cues[mid].start > adjusted) {
      ans = mid;
      hi = mid - 1;
    } else {
      lo = mid + 1;
    }
  }
  return ans !== -1 ? cues[ans] : null;
}

export function exportBookmarksToMarkdown(
  bookmarks: Bookmark[],
  videoTitleMap: Record<string, string>
): string {
  const lines: string[] = [
    '# Smart Video Player Pro — Study Notes & Bookmarks',
    `_Exported on ${new Date().toLocaleString()}_`,
    '',
  ];

  const grouped = new Map<string, Bookmark[]>();
  for (const bm of bookmarks) {
    const list = grouped.get(bm.videoId) ?? [];
    list.push(bm);
    grouped.set(bm.videoId, list);
  }

  grouped.forEach((items, videoId) => {
    lines.push(`## ${videoTitleMap[videoId] ?? 'Video'}`);
    lines.push('');
    items
      .slice()
      .sort((a, b) => a.timestamp - b.timestamp)
      .forEach((bm) => {
        lines.push(`- **[${formatTime(bm.timestamp)}]** \`${bm.tag.toUpperCase()}\` — **${bm.title}**`);
        if (bm.note.trim()) {
          lines.push(`  > ${bm.note.trim().replace(/\n/g, '\n  > ')}`);
        }
      });
    lines.push('');
  });

  return lines.join('\n');
}

export function exportCourseToObsidianMarkdown(
  playlist: Playlist,
  bookmarks: Bookmark[],
  flashcards: Flashcard[]
): string {
  const completedCount = playlist.videos.filter((v) => v.completed).length;
  const totalSec = playlist.videos.reduce((s, v) => s + (v.duration || 0), 0);
  const lines: string[] = [
    '---',
    `title: "${playlist.name.replace(/"/g, '\\"')}"`,
    `source: "Smart Video Player Pro"`,
    `exported: "${new Date().toISOString()}"`,
    `lessons_completed: ${completedCount}`,
    `lessons_total: ${playlist.videos.length}`,
    `total_duration: "${formatDurationHuman(totalSec)}"`,
    'tags: [video-notes, smart-video-player]',
    '---',
    '',
    `# ${playlist.name}`,
    '',
    `> ${playlist.description}`,
    '',
    `## Progress`,
    `- **Completed:** ${completedCount} / ${playlist.videos.length} (${playlist.videos.length > 0 ? Math.round((completedCount / playlist.videos.length) * 100) : 0}%)`,
    '',
  ];

  playlist.videos.forEach((vid) => {
    const vidBms = bookmarks
      .filter((b) => b.videoId === vid.id)
      .sort((a, b) => a.timestamp - b.timestamp);
    const vidCards = flashcards.filter((c) => c.videoId === vid.id);

    lines.push(`## ${vid.completed ? '[x]' : '[ ]'} ${vid.title}`);
    lines.push(`_Module: ${vid.folder} · Duration: ${formatTime(vid.duration)}_`);
    lines.push('');

    if (vid.chapters.length > 0) {
      lines.push('### Chapters');
      vid.chapters.forEach((ch) => {
        lines.push(`- \`${formatTime(ch.start)}\` — ${ch.title}`);
      });
      lines.push('');
    }

    if (vidBms.length > 0) {
      lines.push('### Timestamped Notes');
      vidBms.forEach((bm) => {
        lines.push(`- **[\`${formatTime(bm.timestamp)}\`]** #${bm.tag} **${bm.title}**`);
        if (bm.note.trim()) {
          lines.push(`  > ${bm.note.trim().replace(/\n/g, '\n  > ')}`);
        }
      });
      lines.push('');
    }

    if (vid.notesMarkdown && vid.notesMarkdown.trim()) {
      lines.push('### Study Notebook');
      lines.push(vid.notesMarkdown.trim());
      lines.push('');
    }

    if (vidCards.length > 0) {
      lines.push('### Active-Recall Flashcards');
      vidCards.forEach((c) => {
        lines.push(`- **Q:** ${c.front} (\`${formatTime(c.timestamp)}\`)`);
        lines.push(`  - **A:** ${c.back}`);
      });
      lines.push('');
    }
  });

  return lines.join('\n');
}

export function downloadTextFile(filename: string, content: string, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
