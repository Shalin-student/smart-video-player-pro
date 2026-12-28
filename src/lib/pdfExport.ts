// Pure client-side PDF 1.4 generator (zero external dependencies, 100% offline).
// Pro Print-Grade Layout:
// - Full-bleed Landscape A4 (842 x 595 pt) for Annotated Video Slides & Whiteboard Notebook Pages
//   with ZERO repetitive top timing banners above every page (~92% pure board/page area!).
// - Clean Editorial Portrait A4 (595 x 842 pt) for standalone written notes.

export interface PdfCaptureItem {
  id: string;
  label: string;
  timestamp?: string;
  note?: string;
  jpegDataUrl: string;
  width: number;
  height: number;
}

export interface StudyPdfInput {
  videoTitle: string;
  playlistName: string;
  timestampLabel?: string;
  noteText: string;
  captures: PdfCaptureItem[];
}

function escapePdfText(raw: string): string {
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
    const headingMatch = trimmed.match(/^#{1,3}\s+(.*)$/);
    if (headingMatch) {
      wrapSegment(headingMatch[1], 70).forEach((l) => out.push({ kind: 'heading', text: l }));
      continue;
    }
    const tsMatch = trimmed.match(/^(\[\d{1,2}:\d{2}(?::\d{2})?\])\s*(.*)$/);
    if (tsMatch) {
      const wrapped = wrapSegment(tsMatch[2] || '', 74);
      wrapped.forEach((l, idx) =>
        out.push({ kind: 'timestamp', prefix: idx === 0 ? tsMatch[1] : '', text: l })
      );
      continue;
    }
    const bulletMatch = trimmed.match(/^[-*]\s+(.*)$/);
    if (bulletMatch) {
      const wrapped = wrapSegment(bulletMatch[1], 76);
      wrapped.forEach((l, idx) =>
        out.push({ kind: 'bullet', prefix: idx === 0 ? '-' : ' ', text: l })
      );
      continue;
    }
    wrapSegment(trimmed, 80).forEach((l) => out.push({ kind: 'body', text: l }));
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
  // Portrait A4 for written notes (595 x 842); Landscape A4 for slides & whiteboard sheets (842 x 595)
  const PORTRAIT_W = 595;
  const PORTRAIT_H = 842;
  const LANDSCAPE_W = 842;
  const LANDSCAPE_H = 595;

  interface PdfObject {
    id: number;
    chunks: Uint8Array[];
  }
  interface PendingPage {
    pageW: number;
    pageH: number;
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

  const safeVideoTitle = (input.videoTitle || 'Study Notes').trim();
  const safePlaylist = (input.playlistName || 'Study Course').trim();

  // Subtle single-line micro-footer (zero bulky banners, zero timing clutter!)
  const drawMicroFooter = (pageW: number, marginX: number, pageNum: number, totalPages: number): string[] => {
    const leftMeta = `${safePlaylist.slice(0, 36)}  -  ${safeVideoTitle.slice(0, 56)}`;
    const rightLabel = `Page ${pageNum} of ${totalPages}`;
    const rightX = Math.max(marginX + 200, pageW - marginX - rightLabel.length * 4.6 - 6);
    return [
      '0.88 0.90 0.93 RG',
      '0.6 w',
      `${marginX} 24 m ${pageW - marginX} 24 l S`,
      '0.46 0.50 0.58 rg',
      'BT',
      '/F1 8 Tf',
      `${marginX} 12 Td`,
      `(${escapePdfText(leftMeta)}) Tj`,
      'ET',
      '0.22 0.26 0.34 rg',
      'BT',
      '/F2 8.5 Tf',
      `${Math.round(rightX)} 12 Td`,
      `(${escapePdfText(rightLabel)}) Tj`,
      'ET',
    ];
  };

  const pendingPages: PendingPage[] = [];

  // 1. FULL-PAGE PRO SLIDE & WHITEBOARD CAPTURE PAGES (Landscape A4 — ZERO Top Header Clutter!)
  imageObjs.forEach((img) => {
    const isLandscapeImg = img.capture.width >= img.capture.height * 0.92;
    const pageW = isLandscapeImg ? LANDSCAPE_W : PORTRAIT_W;
    const pageH = isLandscapeImg ? LANDSCAPE_H : PORTRAIT_H;
    const marginX = 18;
    const topPad = 16;
    const footerReserve = 30;

    const maxChars = isLandscapeImg ? 112 : 76;
    const noteLines = img.capture.note?.trim()
      ? wrapSegment(img.capture.note.trim(), maxChars).slice(0, 4)
      : [];
    const noteBoxH = noteLines.length > 0 ? noteLines.length * 13 + 14 : 0;
    const noteGap = noteBoxH > 0 ? 8 : 0;

    pendingPages.push({
      pageW,
      pageH,
      imageRefs: [{ name: img.name, objId: img.objId }],
      buildStream: (pageNum, totalPages) => {
        const availW = pageW - marginX * 2;
        const availH = pageH - topPad - footerReserve - noteBoxH - noteGap;
        const scale = Math.min(availW / Math.max(1, img.capture.width), availH / Math.max(1, img.capture.height));
        const drawW = Math.max(1, Math.round(img.capture.width * scale));
        const drawH = Math.max(1, Math.round(img.capture.height * scale));
        const drawX = Math.round(marginX + (availW - drawW) / 2);
        const drawY = Math.round(footerReserve + noteBoxH + noteGap + (availH - drawH) / 2);

        const cmds: string[] = [
          // Pure crisp white studio page background
          '1 1 1 rg',
          `0 0 ${pageW} ${pageH} re f`,
          // High-resolution slide / whiteboard render
          'q',
          `${drawW} 0 0 ${drawH} ${drawX} ${drawY} cm`,
          `/${img.name} Do`,
          'Q',
          // Hairline pro frame around the board
          '0.82 0.85 0.90 RG',
          '0.75 w',
          `${drawX - 0.5} ${drawY - 0.5} ${drawW + 1} ${drawH + 1} re S`,
        ];

        // Optional clean bottom note strip (only when a slide has an explicit written note)
        if (noteLines.length > 0) {
          const nY = footerReserve + 2;
          cmds.push(
            '0.97 0.98 1.00 rg',
            `${marginX} ${nY} ${availW} ${noteBoxH} re f`,
            '0.84 0.87 0.92 RG',
            '0.65 w',
            `${marginX} ${nY} ${availW} ${noteBoxH} re S`,
            '0.27 0.32 1.00 rg',
            `${marginX} ${nY} 3 ${noteBoxH} re f`
          );
          let ty = nY + noteBoxH - 14;
          for (const line of noteLines) {
            cmds.push(
              '0.12 0.16 0.22 rg',
              'BT',
              '/F1 9.5 Tf',
              `${marginX + 11} ${ty} Td`,
              `(${escapePdfText(line)}) Tj`,
              'ET'
            );
            ty -= 13;
          }
        }

        cmds.push(...drawMicroFooter(pageW, marginX, pageNum, totalPages));
        return cmds.join('\n');
      },
    });
  });

  // 2. CLEAN EDITORIAL WRITTEN NOTES PAGES (Portrait A4 — No dark timing banner!)
  const trimmedNotes = input.noteText.trim();
  if (trimmedNotes) {
    const formatted = parseFormattedNoteLines(trimmedNotes);
    const firstPageMaxLines = 38;
    const nextPageMaxLines = 43;
    const marginX = 40;
    const contentW = PORTRAIT_W - marginX * 2;

    let idx = 0;
    let isFirst = true;
    while (idx < formatted.length) {
      const cap = isFirst ? firstPageMaxLines : nextPageMaxLines;
      const slice = formatted.slice(idx, idx + cap);
      idx += cap;
      const showTitleHeader = isFirst;
      isFirst = false;

      pendingPages.push({
        pageW: PORTRAIT_W,
        pageH: PORTRAIT_H,
        imageRefs: [],
        buildStream: (pageNum, totalPages) => {
          const cmds: string[] = [
            '1 1 1 rg',
            `0 0 ${PORTRAIT_W} ${PORTRAIT_H} re f`,
          ];
          let lineY = PORTRAIT_H - 46;

          if (showTitleHeader) {
            cmds.push(
              '0.27 0.32 1.00 rg',
              'BT',
              '/F3 8 Tf',
              `${marginX} ${lineY} Td`,
              `(${escapePdfText(safePlaylist.toUpperCase().slice(0, 56))}) Tj`,
              'ET',
              '0.07 0.10 0.17 rg',
              'BT',
              '/F2 15 Tf',
              `${marginX} ${lineY - 19} Td`,
              `(${escapePdfText(safeVideoTitle.slice(0, 66))}) Tj`,
              'ET',
              '0.27 0.32 1.00 rg',
              `${marginX} ${lineY - 28} 56 2.2 re f`,
              '0.86 0.88 0.92 RG',
              '0.7 w',
              `${marginX + 58} ${lineY - 27} ${contentW - 58} 0 re S`
            );
            lineY -= 50;
          }

          const lineH = 16.5;
          for (const item of slice) {
            if (lineY < 44) break;
            if (item.kind === 'blank') {
              lineY -= Math.round(lineH * 0.65);
              continue;
            }
            if (item.kind === 'heading') {
              cmds.push(
                '0.08 0.11 0.18 rg',
                'BT',
                '/F2 12 Tf',
                `${marginX} ${lineY} Td`,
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
                  `${marginX} ${lineY} Td`,
                  `(${escapePdfText(prefix)}) Tj`,
                  'ET',
                  '0.12 0.15 0.22 rg',
                  'BT',
                  '/F1 10.5 Tf',
                  `${marginX + prefix.length * 6.3 + 8} ${lineY} Td`,
                  `(${escapePdfText(item.text)}) Tj`,
                  'ET'
                );
              } else {
                cmds.push(
                  '0.12 0.15 0.22 rg',
                  'BT',
                  '/F1 10.5 Tf',
                  `${marginX + 14} ${lineY} Td`,
                  `(${escapePdfText(item.text)}) Tj`,
                  'ET'
                );
              }
            } else if (item.kind === 'bullet') {
              cmds.push(
                '0.27 0.32 1.00 rg',
                'BT',
                '/F2 10.5 Tf',
                `${marginX + 2} ${lineY} Td`,
                `(${escapePdfText(item.prefix || '-')}) Tj`,
                'ET',
                '0.12 0.15 0.22 rg',
                'BT',
                '/F1 10.5 Tf',
                `${marginX + 14} ${lineY} Td`,
                `(${escapePdfText(item.text)}) Tj`,
                'ET'
              );
            } else {
              cmds.push(
                '0.12 0.15 0.22 rg',
                'BT',
                '/F1 10.5 Tf',
                `${marginX} ${lineY} Td`,
                `(${escapePdfText(item.text)}) Tj`,
                'ET'
              );
            }
            lineY -= lineH;
          }

          cmds.push(...drawMicroFooter(PORTRAIT_W, marginX, pageNum, totalPages));
          return cmds.join('\n');
        },
      });
    }
  }

  // Fallback empty page
  if (pendingPages.length === 0) {
    pendingPages.push({
      pageW: LANDSCAPE_W,
      pageH: LANDSCAPE_H,
      imageRefs: [],
      buildStream: (pageNum, totalPages) =>
        [
          '1 1 1 rg',
          `0 0 ${LANDSCAPE_W} ${LANDSCAPE_H} re f`,
          '0.08 0.11 0.18 rg',
          'BT',
          '/F2 14 Tf',
          `36 ${LANDSCAPE_H - 54} Td`,
          `(${escapePdfText(safeVideoTitle.slice(0, 68))}) Tj`,
          'ET',
          '0.35 0.40 0.48 rg',
          'BT',
          '/F1 11 Tf',
          `36 ${LANDSCAPE_H - 82} Td`,
          '(No study pages recorded in this export.) Tj',
          'ET',
          ...drawMicroFooter(LANDSCAPE_W, 36, pageNum, totalPages),
        ].join('\n'),
    });
  }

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
          `${pageId} 0 obj\n<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${p.pageW} ${p.pageH}] /Resources << /Font << /F1 ${fontRegularId} 0 R /F2 ${fontBoldId} 0 R /F3 ${fontMonoId} 0 R >> ${xObjDict} >> /Contents ${contentId} 0 R >>\nendobj\n`
        ),
      ],
    });
  });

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

export function normalizeImageToJpeg(
  dataUrl: string,
  maxWidth = 1600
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
        resolve({ jpegDataUrl: canvas.toDataURL('image/jpeg', 0.9), width: w, height: h });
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
  const safe = input.videoTitle.replace(/[^a-z0-9-_]+/gi, '_').slice(0, 42) || 'study_notes';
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
