import React, { useEffect, useRef, useState } from 'react';
import {
  BookmarkPlus,
  Brain,
  Check,
  Copy,
  Download,
  Highlighter,
  PenTool,
  RotateCcw,
  ScanText,
  Square,
  X,
} from 'lucide-react';
import { runFrameOcr } from '../lib/frameOcr';
import { formatTime } from '../utils/format';

export type FrameStudioMode = 'annotate' | 'ocr';

interface FrameAnnotatorModalProps {
  initialMode: FrameStudioMode;
  frameDataUrl: string;
  timestamp: number;
  videoTitle: string;
  onClose: () => void;
  onSaveAsBookmark: (title: string, note: string, annotatedDataUrl: string) => void;
  onSaveAsFlashcard: (front: string, back: string, thumbnailDataUrl: string) => void;
  onNotify: (msg: string, tone?: 'default' | 'success' | 'info') => void;
}

type DrawTool = 'pen' | 'highlight' | 'box';
type Stroke =
  | { kind: 'path'; tool: 'pen' | 'highlight'; color: string; points: { x: number; y: number }[] }
  | { kind: 'box'; color: string; x0: number; y0: number; x1: number; y1: number };

const COLORS = ['#ffe033', '#fb7185', '#38bdf8', '#34d399', '#ffffff'];

export const FrameAnnotatorModal: React.FC<FrameAnnotatorModalProps> = ({
  initialMode,
  frameDataUrl,
  timestamp,
  videoTitle,
  onClose,
  onSaveAsBookmark,
  onSaveAsFlashcard,
  onNotify,
}) => {
  const [mode, setMode] = useState<FrameStudioMode>(initialMode);
  const [tool, setTool] = useState<DrawTool>('pen');
  const [color, setColor] = useState('#ffe033');
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [noteTitle, setNoteTitle] = useState(`Annotated Frame @ ${formatTime(timestamp)}`);
  const [noteText, setNoteText] = useState('');

  // OCR state
  const [ocrRunning, setOcrRunning] = useState(false);
  const [ocrProgress, setOcrProgress] = useState(0);
  const [ocrStatus, setOcrStatus] = useState('');
  const [ocrText, setOcrText] = useState('');
  const [ocrConfidence, setOcrConfidence] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const drawingRef = useRef(false);
  const activeStrokeRef = useRef<Stroke | null>(null);

  const redraw = (list: Stroke[], draft: Stroke | null = null) => {
    const canvas = canvasRef.current;
    const img = imgRef.current;
    if (!canvas || !img) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    const all = draft ? [...list, draft] : list;
    for (const s of all) {
      ctx.save();
      if (s.kind === 'path') {
        if (s.points.length < 2) {
          ctx.restore();
          continue;
        }
        ctx.beginPath();
        ctx.moveTo(s.points[0].x, s.points[0].y);
        for (let i = 1; i < s.points.length; i++) {
          ctx.lineTo(s.points[i].x, s.points[i].y);
        }
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.strokeStyle = s.color;
        ctx.lineWidth = s.tool === 'highlight' ? 18 : 4;
        ctx.globalAlpha = s.tool === 'highlight' ? 0.36 : 0.96;
        ctx.stroke();
      } else {
        ctx.strokeStyle = s.color;
        ctx.lineWidth = 4;
        ctx.strokeRect(s.x0, s.y0, s.x1 - s.x0, s.y1 - s.y0);
      }
      ctx.restore();
    }
  };

  useEffect(() => {
    const img = new Image();
    img.onload = () => {
      imgRef.current = img;
      const canvas = canvasRef.current;
      if (!canvas) return;
      canvas.width = img.naturalWidth || 960;
      canvas.height = img.naturalHeight || 540;
      redraw(strokes);
    };
    img.src = frameDataUrl;
  }, [frameDataUrl]);

  useEffect(() => {
    redraw(strokes);
  }, [strokes]);

  const toCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (mode !== 'annotate') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = toCanvasPoint(e);
    drawingRef.current = true;
    activeStrokeRef.current =
      tool === 'box'
        ? { kind: 'box', color, x0: pt.x, y0: pt.y, x1: pt.x, y1: pt.y }
        : { kind: 'path', tool, color, points: [pt] };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || !activeStrokeRef.current) return;
    const pt = toCanvasPoint(e);
    if (activeStrokeRef.current.kind === 'box') {
      activeStrokeRef.current = { ...activeStrokeRef.current, x1: pt.x, y1: pt.y };
    } else {
      activeStrokeRef.current.points.push(pt);
    }
    redraw(strokes, activeStrokeRef.current);
  };

  const handlePointerUp = () => {
    if (!drawingRef.current || !activeStrokeRef.current) return;
    const finished = activeStrokeRef.current;
    drawingRef.current = false;
    activeStrokeRef.current = null;
    setStrokes((prev) => [...prev, finished]);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const getExportDataUrl = () => {
    return canvasRef.current?.toDataURL('image/png') || frameDataUrl;
  };

  // Compressed storage thumbnail (WebP/JPEG <= 640px) avoids 3MB base64 PNG bloat in state
  const getCompressedThumbUrl = () => {
    const srcCanvas = canvasRef.current;
    if (!srcCanvas) return frameDataUrl;
    const maxW = 640;
    const scale = Math.min(1, maxW / Math.max(1, srcCanvas.width));
    const tmp = document.createElement('canvas');
    tmp.width = Math.round(srcCanvas.width * scale);
    tmp.height = Math.round(srcCanvas.height * scale);
    const ctx = tmp.getContext('2d');
    if (!ctx) return frameDataUrl;
    ctx.drawImage(srcCanvas, 0, 0, tmp.width, tmp.height);
    const webp = tmp.toDataURL('image/webp', 0.82);
    return webp.startsWith('data:image/webp') ? webp : tmp.toDataURL('image/jpeg', 0.82);
  };

  const handleDownloadPng = () => {
    const url = getExportDataUrl();
    const a = document.createElement('a');
    a.href = url;
    a.download = `${videoTitle.replace(/[^a-z0-9-_]+/gi, '_').slice(0, 36)}_${formatTime(timestamp).replace(/:/g, '-')}_annotated.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    onNotify('Annotated HD PNG downloaded!', 'success');
  };

  const handleRunOcr = async () => {
    setOcrRunning(true);
    setOcrProgress(10);
    setOcrStatus('Loading local OCR model...');
    try {
      const res = await runFrameOcr(frameDataUrl, (pct, st) => {
        setOcrProgress(pct);
        setOcrStatus(st);
      });
      setOcrText(res.text || '(No readable text detected on this frame)');
      setOcrConfidence(res.confidence);
      onNotify(`OCR complete (${res.confidence}% confidence)`, 'success');
    } catch {
      setOcrText('OCR could not initialize in offline/sandboxed environment. Try again with cached language data or online connection.');
      onNotify('OCR engine unavailable offline until cached', 'info');
    } finally {
      setOcrRunning(false);
    }
  };

  useEffect(() => {
    if (initialMode === 'ocr' && !ocrText && !ocrRunning) {
      handleRunOcr();
    }
  }, [initialMode]);

  const handleCopyOcr = async () => {
    try {
      await navigator.clipboard.writeText(ocrText);
      setCopied(true);
      onNotify('Copied frame text to clipboard!', 'success');
      setTimeout(() => setCopied(false), 1800);
    } catch {
      onNotify('Select text and press Ctrl+C to copy', 'info');
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card"
        style={{ maxWidth: 940, width: '96vw', padding: 18 }}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Frame Studio: Annotator and Offline OCR"
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 14, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button
              className={mode === 'annotate' ? 'btn-primary' : 'btn-secondary'}
              style={{ height: 34, fontSize: 12 }}
              onClick={() => setMode('annotate')}
            >
              <PenTool size={14} /> Whiteboard Annotator
            </button>
            <button
              className={mode === 'ocr' ? 'btn-primary' : 'btn-secondary'}
              style={{ height: 34, fontSize: 12 }}
              onClick={() => setMode('ocr')}
            >
              <ScanText size={14} /> Offline Frame OCR
            </button>
            <span className="kbd">{formatTime(timestamp)}</span>
          </div>
          <button className="icon-btn" onClick={onClose} title="Close">
            <X size={16} />
          </button>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.45fr) minmax(260px, 0.85fr)', gap: 16, alignItems: 'start' }}>
          {/* Interactive Canvas Frame */}
          <div>
            <div style={{ border: '2px solid var(--border-strong)', background: '#000', overflow: 'hidden' }}>
              <canvas
                ref={canvasRef}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                style={{
                  width: '100%',
                  height: 'auto',
                  display: 'block',
                  cursor: mode === 'annotate' ? 'crosshair' : 'default',
                  touchAction: 'none',
                }}
              />
            </div>

            {mode === 'annotate' && (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button className={`icon-btn ${tool === 'pen' ? 'active' : ''}`} onClick={() => setTool('pen')}>
                    <PenTool size={14} /> Pen
                  </button>
                  <button className={`icon-btn ${tool === 'highlight' ? 'active' : ''}`} onClick={() => setTool('highlight')}>
                    <Highlighter size={14} /> Highlight
                  </button>
                  <button className={`icon-btn ${tool === 'box' ? 'active' : ''}`} onClick={() => setTool('box')}>
                    <Square size={14} /> Box
                  </button>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  {COLORS.map((c) => (
                    <button
                      key={c}
                      onClick={() => setColor(c)}
                      aria-label={`Select ink color ${c}`}
                      style={{
                        width: 24,
                        height: 24,
                        background: c,
                        border: color === c ? '3px solid var(--accent)' : '2px solid #000',
                        borderRadius: 999,
                      }}
                    />
                  ))}
                  <button
                    className="icon-btn"
                    onClick={() => setStrokes((prev) => prev.slice(0, -1))}
                    disabled={strokes.length === 0}
                    title="Undo last stroke"
                  >
                    <RotateCcw size={13} /> Undo
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Right Action Panel */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {mode === 'annotate' ? (
              <>
                <div style={{ fontSize: 12, fontWeight: 800, textTransform: 'uppercase', color: 'var(--text-muted)' }}>
                  Save Annotated Visual Note
                </div>
                <input
                  className="input-field"
                  value={noteTitle}
                  onChange={(e) => setNoteTitle(e.target.value)}
                  placeholder="Bookmark title"
                />
                <textarea
                  className="input-field"
                  rows={4}
                  value={noteText}
                  onChange={(e) => setNoteText(e.target.value)}
                  placeholder="Explain what you highlighted on this slide..."
                />
                <button
                  className="btn-primary"
                  onClick={() => {
                    onSaveAsBookmark(noteTitle.trim() || `Frame @ ${formatTime(timestamp)}`, noteText.trim(), getCompressedThumbUrl());
                    onClose();
                  }}
                >
                  <BookmarkPlus size={15} /> Save to Visual Bookmarks
                </button>
                <button className="btn-secondary" onClick={handleDownloadPng}>
                  <Download size={15} /> Download Annotated PNG
                </button>
              </>
            ) : (
              <>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: 12, fontWeight: 800, textTransform: 'uppercase', color: 'var(--text-muted)' }}>
                    Extracted Slide / Code Text
                  </span>
                  {ocrConfidence !== null && (
                    <span className="pill-tag tag-review">{ocrConfidence}% conf.</span>
                  )}
                </div>

                {ocrRunning ? (
                  <div style={{ padding: 14, background: 'var(--bg-subtle)', border: '1px solid var(--border-strong)', borderRadius: 10 }}>
                    <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 8 }}>{ocrStatus || 'Scanning frame...'} ({ocrProgress}%)</div>
                    <div className="mini-progress" style={{ height: 8 }}>
                      <div className="mini-progress-fill" style={{ width: `${Math.max(8, ocrProgress)}%` }} />
                    </div>
                  </div>
                ) : (
                  <button className="btn-secondary" style={{ height: 34 }} onClick={handleRunOcr}>
                    <ScanText size={14} /> {ocrText ? 'Re-Scan Frame (OCR)' : 'Extract Text from Frame'}
                  </button>
                )}

                <textarea
                  className="input-field"
                  rows={7}
                  value={ocrText}
                  onChange={(e) => setOcrText(e.target.value)}
                  placeholder="Extracted code, formulas, or slide text appears here..."
                  style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: 12 }}
                />

                <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                  <button className="btn-primary" onClick={handleCopyOcr} disabled={!ocrText.trim()}>
                    {copied ? <Check size={14} /> : <Copy size={14} />}
                    {copied ? 'Copied!' : 'Copy Extracted Text'}
                  </button>
                  <button
                    className="btn-secondary"
                    disabled={!ocrText.trim()}
                    onClick={() => {
                      onSaveAsBookmark(`Slide OCR @ ${formatTime(timestamp)}`, ocrText.trim(), getCompressedThumbUrl());
                      onClose();
                    }}
                  >
                    <BookmarkPlus size={14} /> Save as Visual Note
                  </button>
                  <button
                    className="btn-secondary"
                    disabled={!ocrText.trim()}
                    onClick={() => {
                      onSaveAsFlashcard(`Key slide from ${videoTitle} (${formatTime(timestamp)})`, ocrText.trim(), getCompressedThumbUrl());
                      onClose();
                    }}
                  >
                    <Brain size={14} /> Create 3D Flashcard
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
