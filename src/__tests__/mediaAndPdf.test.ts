import { describe, expect, it } from 'vitest';
import { normalizeExternalMediaUrl } from '../utils/format';
import { buildStudyPdfBlob } from '../lib/pdfExport';

describe('External Video & Image URL Extraction', () => {
  it('normalizes YouTube, Google Drive, Dropbox, GitHub, and direct video/image URLs', () => {
    const yt = normalizeExternalMediaUrl('youtu.be/dQw4w9WgXcQ', 'video');
    expect(yt?.kind).toBe('youtube');
    expect(yt?.youtubeId).toBe('dQw4w9WgXcQ');
    expect(yt?.thumbnailUrl).toContain('dQw4w9WgXcQ');

    const gdImg = normalizeExternalMediaUrl(
      'https://drive.google.com/file/d/1AbCdEfGhIjKlMnOp/view?usp=sharing',
      'image'
    );
    expect(gdImg?.url).toBe('https://lh3.googleusercontent.com/d/1AbCdEfGhIjKlMnOp=w1200');

    const gdVid = normalizeExternalMediaUrl(
      'https://drive.google.com/file/d/1AbCdEfGhIjKlMnOp/view?usp=sharing',
      'video'
    );
    expect(gdVid?.url).toBe('https://drive.google.com/uc?export=download&id=1AbCdEfGhIjKlMnOp');

    const dbx = normalizeExternalMediaUrl('https://www.dropbox.com/s/xyz/01_Physics_Laws.mp4?dl=0', 'video');
    expect(dbx?.url).toContain('raw=1');
    expect(dbx?.suggestedTitle).toBe('01 Physics Laws');

    const direct = normalizeExternalMediaUrl('https://cdn.example.com/courses/Lecture_12_Algebra.mp4', 'video');
    expect(direct?.kind).toBe('video');
    expect(direct?.suggestedTitle).toBe('Lecture 12 Algebra');
  });
});

describe('Client-Side Pause Study PDF Generator', () => {
  it('builds a valid PDF 1.4 binary blob containing written notes', async () => {
    const blob = buildStudyPdfBlob({
      videoTitle: 'Lecture 01 - Trigonometry',
      playlistName: 'SSC CGL Math',
      timestampLabel: '12:34',
      noteText: 'sin^2(x) + cos^2(x) = 1\nRemember standard angle values.',
      captures: [],
    });
    expect(blob.type).toBe('application/pdf');
    expect(blob.size).toBeGreaterThan(300);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const text = new TextDecoder('latin1').decode(bytes);
    expect(text.startsWith('%PDF-1.4')).toBe(true);
    expect(text).toContain('Lecture 01 - Trigonometry');
    expect(text).toContain('Remember standard angle values.');
    expect(text.trim().endsWith('%%EOF')).toBe(true);
  });

  it('combines multiple queued screenshots with per-capture notes into a single multi-page PDF', async () => {
    const fakeJpeg = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AVN//2Q==';
    const blob = buildStudyPdfBlob({
      videoTitle: '003 - SSC CGL Maths',
      playlistName: 'SSC Maths',
      timestampLabel: '03:46',
      noteText: '',
      captures: [
        { id: 'c1', label: 'Bookmark @ 01:12', timestamp: '01:12', note: 'Formula 1: a^2 - b^2 = (a-b)(a+b)', jpegDataUrl: fakeJpeg, width: 640, height: 360 },
        { id: 'c2', label: 'Annotated Frame', timestamp: '03:46', note: 'Shortcut trick for percentage', jpegDataUrl: fakeJpeg, width: 640, height: 360 },
      ],
    });
    const text = new TextDecoder('latin1').decode(new Uint8Array(await blob.arrayBuffer()));
    expect(text).toContain('/MediaBox [0 0 842 595]');
    expect(text).not.toContain('Paused @');
    expect(text).not.toContain('FIG 01');
    expect(text).toContain('Page 1 of 2');
    expect(text).toContain('Page 2 of 2');
    expect(text).toContain('Formula 1: a^2 - b^2 = \\(a-b\\)\\(a+b\\)');
    expect(text).toContain('Shortcut trick for percentage');
  });
});
