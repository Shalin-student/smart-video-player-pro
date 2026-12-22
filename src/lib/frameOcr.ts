// 100% client-side offline OCR for copying code, formulas, and slide text straight off any paused video frame.
// Dynamically imports tesseract.js on demand so initial app bundle stays ultra-light.

export interface OcrResult {
  text: string;
  confidence: number;
}

export async function runFrameOcr(
  imageDataUrl: string,
  onProgress?: (pct: number, status: string) => void
): Promise<OcrResult> {
  onProgress?.(5, 'Initializing OCR engine...');
  const Tesseract = await import('tesseract.js');
  const result = await Tesseract.recognize(imageDataUrl, 'eng', {
    logger: (msg: { status?: string; progress?: number }) => {
      if (typeof msg.progress === 'number') {
        onProgress?.(Math.round(msg.progress * 100), msg.status ?? 'Recognizing text...');
      }
    },
  });

  const text = (result.data.text || '').replace(/\n{3,}/g, '\n\n').trim();
  const confidence = Math.round(result.data.confidence || 0);
  return { text, confidence };
}
