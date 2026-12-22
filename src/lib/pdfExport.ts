// Pure client-side PDF 1.4 generator (zero external dependencies, 100% offline).
// Developer-grade study session report with structured metadata card, formatted
// timestamped notes, framed annotated screenshots, and consistent page footers.

export interface PdfCaptureItem {
  id: string;
  label: string;
  timestamp: string;
  note?: string;
  jpegDataUrl: string;
  width: number;
  height: number;
}

export interface StudyPdfInput {
  videoTitle: string;
  playlistName: string;
  timestampLabel: string;
  noteText: string;
  captures: PdfCaptureItem[];
}

function escapePdfText(raw: string): string {
  // Replace non-Latin1 characters with clean ASCII equivalents for Type1 Helvetica
  const ascii = raw
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[–—]/g, '-')
    .replace(/→/g, '->')
    .replace(/×/g, 'x')
    .replace(/•/g, '-')
    .replace(/[^\x20-\x7E]/g, ' ');
  return ascii.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

interface FormattedLine {
  kind: 'blank' | 'heading' | 'timestamp' | 'bullet' | 'body';
  prefix?: string;
  text: string;
}

function wrapSegment(text: string, maxChars: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [''];
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    if (!current) {
      current = w;
    } else if (current.length + 1 + w.length <= maxChars) {
      current += ` ${w}`;
    } else {
      lines.push(current);
      current = w;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function parseFormattedNoteLines(raw: string): FormattedLine[] {
  const out: FormattedLine[] = [];
  const paragraphs = raw.replace(/\r\n/g, '\n').split('\n');
  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      out.push({ kind: 'blank', text: '' });
      continue;
    }
    // Markdown-style heading: # Title / ## Title
    const headingMatch = trimmed.match(/^#{1,3}\s+(.*)$/);
    if (headingMatch) {
      wrapSegment(headingMatch[1], 68).forEach((l) => out.push({ kind: 'heading', text: l }));
      continue;
    }
    // Timestamped note line: [12:34] Notes...
    const tsMatch = trimmed.match(/^(\[\d{1,2}:\d{2}(?::\d{2})?\])\s*(.*)$/);
    if (tsMatch) {
      const wrapped = wrapSegment(tsMatch[2] || '', 72);
      wrapped.forEach((l, idx) =>
        out.push({ kind: 'timestamp', prefix: idx === 0 ? tsMatch[1] : '', text: l })
      );
      continue;
    }
    // Bullet item: - item / * item
    const bulletMatch = trimmed.match(/^[-*]\s+(.*)$/);
    if (bulletMatch) {
      const wrapped = wrapSegment(bulletMatch[1], 74);
      wrapped.forEach((l, idx) =>
        out.push({ kind: 'bullet', prefix: idx === 0 ? '-' : ' ', text: l })
      );
      continue;
    }
    // Normal body line
    wrapSegment(trimmed, 78).forEach((l) => out.push({ kind: 'body', text: l }));
  }
  return out;
}

function dataUrlToUint8Array(dataUrl: string): Uint8Array | null {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return null;
  try {
    const bin = atob(dataUrl.slice(commaIdx + 1));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

function encodeAscii(str: string): Uint8Array {
  const out = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) {
    out[i] = str.charCodeAt(i) & 0xff;
  }
  return out;
}

export function buildStudyPdfBlob(input: StudyPdfInput): Blob {
  // A4 portrait points: 595 x 842
  const PAGE_W = 595;
  const PAGE_H = 842;
  const MARGIN = 40;
  const CONTENT_W = PAGE_W - MARGIN * 2; // 515

  interface PdfObject {
    id: number;
    chunks: Uint8Array[];
  }
  interface PendingPage {
    buildStream: (pageNum: number, totalPages: number) => string;
    imageRefs: { name: string; objId: number }[];
  }

  const objects: PdfObject[] = [];
  let nextId = 1;
  const allocId = () => nextId++;

  const catalogId = allocId();
  const pagesId = allocId();
  const fontRegularId = allocId();
  const fontBoldId = allocId();
  const fontMonoId = allocId();

  // Pre-register valid JPEG image XObjects
  const imageObjs: {
    capture: PdfCaptureItem;
    objId: number;
    name: string;
  }[] = [];

  input.captures.forEach((cap, idx) => {
    const bytes = dataUrlToUint8Array(cap.jpegDataUrl);
    if (!bytes || bytes.length < 4) return;
    const objId = allocId();
    const name = `Im${idx + 1}`;
    const w = Math.max(1, Math.round(cap.width));
    const h = Math.max(1, Math.round(cap.height));
    objects.push({
      id: objId,
      chunks: [
        encodeAscii(
          `${objId} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${bytes.length} >>\nstream\n`
        ),
        bytes,
        encodeAscii(`\nendstream\nendobj\n`),
      ],
    });
    imageObjs.push({ capture: cap, objId, name });
  });

  const dateLabel = new Date().toLocaleString();
  const safeVideoTitle = (input.videoTitle || 'Study Session').trim();
  const safePlaylist = (input.playlistName || 'Local Playlist').trim();

  const drawHeader = (sectionLabel: string): string[] => [
    // Deep slate top banner
    '0.06 0.09 0.16 rg',
    `0 ${PAGE_H - 80} ${PAGE_W} 80 re f`,
    // Signature electric gold accent stripe
    '1.00 0.88 0.20 rg',
    `0 ${PAGE_H - 84} ${PAGE_W} 4 re f`,
    // Eyebrow label
    '1.00 0.88 0.20 rg',
    'BT',
    '/F3 7.5 Tf',
    `${MARGIN} ${PAGE_H - 22} Td`,
    `(${escapePdfText(`SMART VIDEO PLAYER PRO  //  ${sectionLabel.toUpperCase()}`)}) Tj`,
    'ET',
    // Main Video Title
    '1 1 1 rg',
    'BT',
    '/F2 14.5 Tf',
    `${MARGIN} ${PAGE_H - 44} Td`,
    `(${escapePdfText(safeVideoTitle.slice(0, 68))}) Tj`,
    'ET',
    // Subtitle Metadata Line
    '0.72 0.77 0.86 rg',
    'BT',
    '/F1 9 Tf',
    `${MARGIN} ${PAGE_H - 64} Td`,
    `(${escapePdfText(`${safePlaylist.slice(0, 44)}  |  Paused @ ${input.timestampLabel}  |  ${dateLabel}`)}) Tj`,
    'ET',
  ];

  const drawFooter = (pageNum: number, totalPages: number): string[] => [
    '0.85 0.87 0.91 RG',
    '0.75 w',
    `${MARGIN} 36 m ${PAGE_W - MARGIN} 36 l S`,
    '0.44 0.48 0.56 rg',
    'BT',
    '/F1 8 Tf',
    `${MARGIN} 22 Td`,
    '(Smart Video Player Pro  -  100% Local Private Study Export) Tj',
    'ET',
    'BT',
    '/F2 8 Tf',
    `${PAGE_W - MARGIN - 52} 22 Td`,
    `(Page ${pageNum} of ${totalPages}) Tj`,
    'ET',
  ];

  const pendingPages: PendingPage[] = [];

  // 1. Written Notes Page(s) with Metadata Card & Developer-Styled Notes Container
  const trimmedNotes = input.noteText.trim();
  if (trimmedNotes) {
    const formatted = parseFormattedNoteLines(trimmedNotes);
    const firstPageMaxLines = 31;
    const nextPageMaxLines = 38;

    let idx = 0;
    let isFirst = true;
    while (idx < formatted.length) {
      const cap = isFirst ? firstPageMaxLines : nextPageMaxLines;
      const slice = formatted.slice(idx, idx + cap);
      idx += cap;
      const drawMeta = isFirst;
      isFirst = false;

      pendingPages.push({
        imageRefs: [],
        buildStream: (pageNum, totalPages) => {
          const cmds: string[] = [...drawHeader('Study Session Notes')];
          let cursorY = PAGE_H - 106;

          if (drawMeta) {
            // Structured Metadata Card
            const metaH = 54;
            const metaY = cursorY - metaH;
            cmds.push(
              '0.96 0.97 0.99 rg',
              `${MARGIN} ${metaY} ${CONTENT_W} ${metaH} re f`,
              '0.82 0.85 0.91 RG',
              '0.8 w',
              `${MARGIN} ${metaY} ${CONTENT_W} ${metaH} re S`,
              // Small vertical blue pill accent
              '0.27 0.32 1.00 rg',
              `${MARGIN} ${metaY} 4 ${metaH} re f`
            );
            const col2X = MARGIN + 265;
            cmds.push(
              '0.42 0.46 0.54 rg',
              'BT',
              '/F3 7.5 Tf',
              `${MARGIN + 14} ${metaY + 37} Td`,
              '(LESSON / PLAYLIST) Tj',
              'ET',
              '0.08 0.11 0.18 rg',
              'BT',
              '/F2 9.5 Tf',
              `${MARGIN + 14} ${metaY + 23} Td`,
              `(${escapePdfText(safePlaylist.slice(0, 38))}) Tj`,
              'ET',
              '0.42 0.46 0.54 rg',
              'BT',
              '/F1 8 Tf',
              `${MARGIN + 14} ${metaY + 10} Td`,
              `(${escapePdfText(`Paused at ${input.timestampLabel}`)}) Tj`,
              'ET',
              // Right column summary
              '0.42 0.46 0.54 rg',
              'BT',
              '/F3 7.5 Tf',
              `${col2X} ${metaY + 37} Td`,
              '(SESSION SUMMARY) Tj',
              'ET',
              '0.08 0.11 0.18 rg',
              'BT',
              '/F2 9.5 Tf',
              `${col2X} ${metaY + 23} Td`,
              `(${escapePdfText(`${imageObjs.length} Capture${imageObjs.length === 1 ? '' : 's'}  |  ${trimmedNotes.split(/\s+/).length} Words`)}) Tj`,
              'ET',
              '0.42 0.46 0.54 rg',
              'BT',
              '/F1 8 Tf',
              `${col2X} ${metaY + 10} Td`,
              `(${escapePdfText(dateLabel)}) Tj`,
              'ET'
            );
            cursorY = metaY - 22;
          }

          // Notes Section Heading
          cmds.push(
            '0.08 0.11 0.18 rg',
            'BT',
            '/F2 11.5 Tf',
            `${MARGIN} ${cursorY} Td`,
            `(${drawMeta ? 'WRITTEN PAUSE-SCREEN NOTES' : 'WRITTEN NOTES (CONT.)'}) Tj`,
            'ET',
            '0.27 0.32 1.00 rg',
            `${MARGIN} ${cursorY - 6} 48 2.5 re f`
          );

          cursorY -= 20;
          const lineH = 16;
          const cardPad = 14;
          const cardH = Math.max(88, slice.length * lineH + cardPad * 2);
          const cardY = Math.max(54, cursorY - cardH);

          // Styled Notes Card Frame
          cmds.push(
            '0.99 0.99 0.98 rg',
            `${MARGIN} ${cardY} ${CONTENT_W} ${cardH} re f`,
            '0.84 0.86 0.90 RG',
            '0.75 w',
            `${MARGIN} ${cardY} ${CONTENT_W} ${cardH} re S`,
            '0.27 0.32 1.00 rg',
            `${MARGIN} ${cardY} 3.5 ${cardH} re f`
          );

          let lineY = cursorY - cardPad - 10;
          for (const item of slice) {
            if (lineY < cardY + 8) break;
            if (item.kind === 'blank') {
              lineY -= Math.round(lineH * 0.72);
              continue;
            }
            if (item.kind === 'heading') {
              cmds.push(
                '0.08 0.11 0.18 rg',
                'BT',
                '/F2 11.5 Tf',
                `${MARGIN + 16} ${lineY} Td`,
                `(${escapePdfText(item.text)}) Tj`,
                'ET'
              );
            } else if (item.kind === 'timestamp') {
              const prefix = item.prefix || '';
              if (prefix) {
                cmds.push(
                  '0.27 0.32 1.00 rg',
                  'BT',
                  '/F3 9.5 Tf',
                  `${MARGIN + 16} ${lineY} Td`,
                  `(${escapePdfText(prefix)}) Tj`,
                  'ET',
                  '0.14 0.17 0.24 rg',
                  'BT',
                  '/F1 10.5 Tf',
                  `${MARGIN + 16 + prefix.length * 6.4 + 8} ${lineY} Td`,
                  `(${escapePdfText(item.text)}) Tj`,
                  'ET'
                );
              } else {
                cmds.push(
                  '0.14 0.17 0.24 rg',
                  'BT',
                  '/F1 10.5 Tf',
                  `${MARGIN + 26} ${lineY} Td`,
                  `(${escapePdfText(item.text)}) Tj`,
                  'ET'
                );
              }
            } else if (item.kind === 'bullet') {
              cmds.push(
                '0.27 0.32 1.00 rg',
                'BT',
                '/F2 10.5 Tf',
                `${MARGIN + 18} ${lineY} Td`,
                `(${escapePdfText(item.prefix || ' ')}) Tj`,
                'ET',
                '0.14 0.17 0.24 rg',
                'BT',
                '/F1 10.5 Tf',
                `${MARGIN + 30} ${lineY} Td`,
                `(${escapePdfText(item.text)}) Tj`,
                'ET'
              );
            } else {
              cmds.push(
                '0.14 0.17 0.24 rg',
                'BT',
                '/F1 10.5 Tf',
                `${MARGIN + 16} ${lineY} Td`,
                `(${escapePdfText(item.text)}) Tj`,
                'ET'
              );
            }
            lineY -= lineH;
          }

          cmds.push(...drawFooter(pageNum, totalPages));
          return cmds.join('\n');
        },
      });
    }
  }

  // 2. Framed High-Res Annotated Screenshot & Bookmark Pages (preserved aspect ratio, zero stretch!)
  imageObjs.forEach((img, idx) => {
    const figNum = String(idx + 1).padStart(2, '0');
    const noteLines = img.capture.note?.trim()
      ? wrapSegment(img.capture.note.trim(), 78).slice(0, 6)
      : [];
    const noteBoxH = noteLines.length > 0 ? noteLines.length * 14 + 24 : 0;

    pendingPages.push({
      imageRefs: [{ name: img.name, objId: img.objId }],
      buildStream: (pageNum, totalPages) => {
        const capBarY = PAGE_H - 126;
        const maxImgW = CONTENT_W - 18;
        const maxImgH = PAGE_H - 220 - (noteBoxH > 0 ? noteBoxH + 18 : 0);
        const scale = Math.min(maxImgW / img.capture.width, maxImgH / img.capture.height);
        const drawW = Math.round(img.capture.width * scale);
        const drawH = Math.round(img.capture.height * scale);
        const cardX = MARGIN;
        const cardW = CONTENT_W;
        const drawX = Math.round(cardX + (cardW - drawW) / 2);
        const drawY = Math.round(capBarY - 12 - drawH);
        const framePad = 8;

        const cmds: string[] = [
          ...drawHeader(`Study Capture  ${idx + 1} / ${imageObjs.length}`),
          // Caption Header Bar
          '0.95 0.96 0.98 rg',
          `${cardX} ${capBarY} ${cardW} 28 re f`,
          '0.82 0.85 0.90 RG',
          '0.8 w',
          `${cardX} ${capBarY} ${cardW} 28 re S`,
          // Blue figure pill
          '0.27 0.32 1.00 rg',
          `${cardX + 6} ${capBarY + 6} 54 16 re f`,
          '1 1 1 rg',
          'BT',
          '/F3 7.5 Tf',
          `${cardX + 12} ${capBarY + 11} Td`,
          `(FIG ${figNum}) Tj`,
          'ET',
          // Label text
          '0.08 0.11 0.18 rg',
          'BT',
          '/F2 10 Tf',
          `${cardX + 68} ${capBarY + 10} Td`,
          `(${escapePdfText(img.capture.label.slice(0, 56))}) Tj`,
          'ET',
          // Timestamp badge on right
          '0.99 0.93 0.65 rg',
          `${cardX + cardW - 68} ${capBarY + 6} 62 16 re f`,
          '0.08 0.11 0.18 rg',
          'BT',
          '/F3 8 Tf',
          `${cardX + cardW - 58} ${capBarY + 11} Td`,
          `(@ ${escapePdfText(img.capture.timestamp)}) Tj`,
          'ET',
          // Framed screenshot container with crisp double border
          '0.98 0.98 0.99 rg',
          `${drawX - framePad} ${drawY - framePad} ${drawW + framePad * 2} ${drawH + framePad * 2} re f`,
          '0.78 0.82 0.88 RG',
          '1 w',
          `${drawX - framePad} ${drawY - framePad} ${drawW + framePad * 2} ${drawH + framePad * 2} re S`,
          'q',
          `${drawW} 0 0 ${drawH} ${drawX} ${drawY} cm`,
          `/${img.name} Do`,
          'Q',
        ];

        // Optional Per-Capture / Bookmark Note Card beneath the image
        if (noteLines.length > 0) {
          const nY = Math.max(48, drawY - framePad - 14 - noteBoxH);
          cmds.push(
            '0.97 0.98 0.99 rg',
            `${cardX} ${nY} ${cardW} ${noteBoxH} re f`,
            '0.82 0.85 0.90 RG',
            '0.75 w',
            `${cardX} ${nY} ${cardW} ${noteBoxH} re S`,
            '0.27 0.32 1.00 rg',
            `${cardX} ${nY} 3.5 ${noteBoxH} re f`
          );
          let ty = nY + noteBoxH - 16;
          for (const line of noteLines) {
            cmds.push(
              '0.12 0.16 0.22 rg',
              'BT',
              '/F1 10 Tf',
              `${cardX + 14} ${ty} Td`,
              `(${escapePdfText(line)}) Tj`,
              'ET'
            );
            ty -= 14;
          }
        }

        cmds.push(...drawFooter(pageNum, totalPages));
        return cmds.join('\n');
      },
    });
  });

  // Fallback empty page
  if (pendingPages.length === 0) {
    pendingPages.push({
      imageRefs: [],
      buildStream: (pageNum, totalPages) =>
        [
          ...drawHeader('Study Session'),
          '0.22 0.26 0.34 rg',
          'BT',
          '/F1 11.5 Tf',
          `${MARGIN} ${PAGE_H - 132} Td`,
          '(No captures or notes recorded in this session.) Tj',
          'ET',
          ...drawFooter(pageNum, totalPages),
        ].join('\n'),
    });
  }

  // Materialize pages with exact Page X of Y numbers
  const pageIds: number[] = [];
  const totalPages = pendingPages.length;
  pendingPages.forEach((p, i) => {
    const contentId = allocId();
    const pageId = allocId();
    pageIds.push(pageId);

    const streamBytes = encodeAscii(p.buildStream(i + 1, totalPages));
    objects.push({
      id: contentId,
      chunks: [
        encodeAscii(`${contentId} 0 obj\n<< /Length ${streamBytes.length} >>\nstream\n`),
        streamBytes,
        encodeAscii(`\nendstream\nendobj\n`),
      ],
    });

    const xObjDict =
      p.imageRefs.length > 0
        ? `/XObject << ${p.imageRefs.map((r) => `/${r.name} ${r.objId} 0 R`).join(' ')} >>`
        : '';

    objects.push({
      id: pageId,
      chunks: [
        encodeAscii(
          `${pageId} 0 obj\n<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 ${fontRegularId} 0 R /F2 ${fontBoldId} 0 R /F3 ${fontMonoId} 0 R >> ${xObjDict} >> /Contents ${contentId} 0 R >>\nendobj\n`
        ),
      ],
    });
  });

  // Standard PDF Fonts & Catalog
  objects.push({
    id: fontRegularId,
    chunks: [
      encodeAscii(`${fontRegularId} 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n`),
    ],
  });
  objects.push({
    id: fontBoldId,
    chunks: [
      encodeAscii(`${fontBoldId} 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n`),
    ],
  });
  objects.push({
    id: fontMonoId,
    chunks: [
      encodeAscii(`${fontMonoId} 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier-Bold >>\nendobj\n`),
    ],
  });
  objects.push({
    id: pagesId,
    chunks: [
      encodeAscii(
        `${pagesId} 0 obj\n<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>\nendobj\n`
      ),
    ],
  });
  objects.push({
    id: catalogId,
    chunks: [encodeAscii(`${catalogId} 0 obj\n<< /Type /Catalog /Pages ${pagesId} 0 R >>\nendobj\n`)],
  });

  objects.sort((a, b) => a.id - b.id);

  const outputParts: Uint8Array[] = [];
  const headerBytes = new Uint8Array([
    0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a,
  ]);
  outputParts.push(headerBytes);

  let byteOffset = headerBytes.length;
  const offsets: number[] = [0];

  for (const obj of objects) {
    offsets.push(byteOffset);
    for (const chunk of obj.chunks) {
      outputParts.push(chunk);
      byteOffset += chunk.length;
    }
  }

  const xrefOffset = byteOffset;
  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  xref += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  outputParts.push(encodeAscii(xref));

  return new Blob(outputParts as BlobPart[], { type: 'application/pdf' });
}

// Converts any WebP/PNG/JPEG data URL into a guaranteed JPEG data URL + exact pixel dimensions for PDF DCTDecode embedding
export function normalizeImageToJpeg(
  dataUrl: string,
  maxWidth = 1280
): Promise<{ jpegDataUrl: string; width: number; height: number } | null> {
  return new Promise((resolve) => {
    if (!dataUrl || typeof document === 'undefined') {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const natW = img.naturalWidth || 640;
      const natH = img.naturalHeight || 360;
      if (dataUrl.startsWith('data:image/jpeg') && natW <= maxWidth) {
        resolve({ jpegDataUrl: dataUrl, width: natW, height: natH });
        return;
      }
      const scale = natW > maxWidth ? maxWidth / natW : 1;
      const w = Math.max(1, Math.round(natW * scale));
      const h = Math.max(1, Math.round(natH * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(null);
        return;
      }
      ctx.fillStyle = '#090b10';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      try {
        resolve({ jpegDataUrl: canvas.toDataURL('image/jpeg', 0.88), width: w, height: h });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

export function downloadStudyPdf(input: StudyPdfInput): string {
  const blob = buildStudyPdfBlob(input);
  const url = URL.createObjectURL(blob);
  const safe = input.videoTitle.replace(/[^a-z0-9-_]+/gi, '_').slice(0, 36) || 'study_notes';
  const fileName = `${safe}_study_notes.pdf`;
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return fileName;
}
