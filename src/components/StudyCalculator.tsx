import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Copy, GripHorizontal, X } from 'lucide-react';
import { evaluateMathExpression } from '../lib/pauseCanvas';

interface StudyCalculatorProps {
  onClose: () => void;
  /** Optional initial right offset in px (e.g. when Note box is open beside it) */
  rightOffset?: number;
  /** Optional container z-index override */
  zIndex?: number;
}

interface CalcHistoryEntry {
  expr: string;
  result: string;
}

const EVAL_SCI_KEYS = ['√', 'x²', '1/x', 'π', 'sin', 'cos', 'tan', 'log'] as const;

export const StudyCalculator: React.FC<StudyCalculatorProps> = ({
  onClose,
  rightOffset = 16,
  zIndex = 95,
}) => {
  const [display, setDisplay] = useState('');
  const [history, setHistory] = useState<CalcHistoryEntry[]>([]);
  const [showSci, setShowSci] = useState(false);
  const [resultFlash, setResultFlash] = useState(false);
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);

  const cardRef = useRef<HTMLDivElement | null>(null);
  const displayRef = useRef(display);
  displayRef.current = display;

  const pulseKey = useCallback((label: string) => {
    setActiveKey(label);
    window.setTimeout(() => setActiveKey((cur) => (cur === label ? null : cur)), 135);
  }, []);

  const flashResult = useCallback(() => {
    setResultFlash(true);
    window.setTimeout(() => setResultFlash(false), 260);
  }, []);

  const runUnary = useCallback(
    (op: string) => {
      const cur = displayRef.current || '0';
      const val = parseFloat(evaluateMathExpression(cur));
      if (!Number.isFinite(val)) {
        setDisplay('Error');
        return;
      }
      let out = NaN;
      let exprLabel = `${op}(${cur})`;
      if (op === '√') out = val >= 0 ? Math.sqrt(val) : NaN;
      else if (op === 'x²') {
        out = val * val;
        exprLabel = `(${cur})²`;
      } else if (op === '1/x') {
        out = val === 0 ? NaN : 1 / val;
        exprLabel = `1/(${cur})`;
      } else if (op === 'sin') out = Math.sin((val * Math.PI) / 180);
      else if (op === 'cos') out = Math.cos((val * Math.PI) / 180);
      else if (op === 'tan') out = Math.tan((val * Math.PI) / 180);
      else if (op === 'log') out = val > 0 ? Math.log10(val) : NaN;
      else if (op === '±') {
        out = -val;
        exprLabel = `-(${cur})`;
      }

      if (!Number.isFinite(out)) {
        setDisplay('Error');
        return;
      }
      const formatted = String(Math.round(out * 1e10) / 1e10);
      setHistory((h) => [{ expr: exprLabel, result: formatted }, ...h.slice(0, 5)]);
      setDisplay(formatted);
      flashResult();
    },
    [flashResult]
  );

  const handleKey = useCallback(
    (k: string) => {
      pulseKey(k);
      if (k === 'C') {
        setDisplay('');
        return;
      }
      if (k === '⌫') {
        setDisplay((d) => (d === 'Error' ? '' : d.slice(0, -1)));
        return;
      }
      if (k === 'π') {
        setDisplay((d) => (d === 'Error' ? '3.14159265' : d + '3.14159265'));
        return;
      }
      if (['√', 'x²', '1/x', 'sin', 'cos', 'tan', 'log', '±'].includes(k)) {
        runUnary(k);
        return;
      }
      if (k === '=') {
        const expr = displayRef.current.trim();
        if (!expr) return;
        const res = evaluateMathExpression(expr);
        if (res !== 'Error') {
          setHistory((h) => [{ expr, result: res }, ...h.slice(0, 5)]);
          flashResult();
        }
        setDisplay(res);
        return;
      }
      setDisplay((d) => (d === 'Error' ? k : d + k));
    },
    [pulseKey, runUnary, flashResult]
  );

  // Capture physical keyboard seamlessly whenever Calculator is open (never triggers video/editor shortcuts!)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) {
        // Allow Ctrl+C to copy current display cleanly
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c' && displayRef.current) {
          navigator.clipboard?.writeText(displayRef.current).catch(() => {});
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1200);
        }
        return;
      }
      const key = e.key;
      if (key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }
      if (key === 'Enter' || key === '=') {
        e.preventDefault();
        e.stopPropagation();
        handleKey('=');
        return;
      }
      if (key === 'Backspace') {
        e.preventDefault();
        e.stopPropagation();
        handleKey('⌫');
        return;
      }
      if (key === 'Delete' || key === 'c' || key === 'C') {
        e.preventDefault();
        e.stopPropagation();
        handleKey('C');
        return;
      }
      if (/^[0-9.()+\-%^]$/.test(key)) {
        e.preventDefault();
        e.stopPropagation();
        handleKey(key);
        return;
      }
      if (key === '*') {
        e.preventDefault();
        e.stopPropagation();
        handleKey('×');
        return;
      }
      if (key === '/') {
        e.preventDefault();
        e.stopPropagation();
        handleKey('÷');
        return;
      }
      // Block stray single-letter shortcuts (F, Space, M, B, etc.) while calculator is open!
      if (key.length === 1 || key === ' ') {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [handleKey, onClose]);

  const startDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    const card = cardRef.current;
    if (!card) return;
    e.preventDefault();
    e.stopPropagation();
    const rect = card.getBoundingClientRect();
    const offsetX = e.clientX - rect.left;
    const offsetY = e.clientY - rect.top;
    const onMove = (ev: PointerEvent) => {
      const maxX = Math.max(8, window.innerWidth - rect.width - 8);
      const maxY = Math.max(8, window.innerHeight - rect.height - 8);
      setPos({
        x: Math.max(8, Math.min(maxX, ev.clientX - offsetX)),
        y: Math.max(8, Math.min(maxY, ev.clientY - offsetY)),
      });
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleCopy = () => {
    const val = display || '0';
    navigator.clipboard?.writeText(val).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1200);
  };

  const mainKeys = [
    'C', '⌫', '(', ')',
    '7', '8', '9', '÷',
    '4', '5', '6', '×',
    '1', '2', '3', '-',
    '0', '.', '%', '+',
    '√', 'x²', '^', '=',
  ];

  return (
    <div
      ref={cardRef}
      className="pro-study-calc"
      role="dialog"
      aria-label="Study Calculator"
      data-testid="pro-study-calculator"
      style={
        pos
          ? { position: 'fixed', left: pos.x, top: pos.y, right: 'auto', zIndex }
          : { right: rightOffset, zIndex }
      }
      onPointerDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="pro-calc-head" onPointerDown={startDrag} title="Drag to move calculator">
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <GripHorizontal size={13} style={{ opacity: 0.65 }} />
          <span className="pro-calc-title">Calculator</span>
          <span className="pro-calc-kbd-badge">Keyboard Ready</span>
        </div>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          <button
            type="button"
            className={`pro-calc-mini ${showSci ? 'active' : ''}`}
            onClick={() => setShowSci((s) => !s)}
            title="Toggle scientific functions"
          >
            Sci
          </button>
          <button
            type="button"
            className="pro-calc-mini"
            onClick={handleCopy}
            title="Copy result (Ctrl+C)"
            aria-label="Copy result"
          >
            {copied ? <Check size={12} color="#4ade80" /> : <Copy size={12} />}
          </button>
          <button
            type="button"
            className="pro-calc-mini danger"
            onClick={onClose}
            title="Close (Esc)"
            aria-label="Close calculator"
          >
            <X size={12} />
          </button>
        </div>
      </div>

      {history.length > 0 && (
        <div className="pro-calc-history" aria-label="Calculation history">
          {history.map((item, idx) => (
            <button
              key={`${item.expr}-${idx}`}
              type="button"
              className="pro-calc-hist-row"
              onClick={() => setDisplay(item.result)}
              title="Click to reuse result"
            >
              <span className="pro-calc-hist-expr">{item.expr}</span>
              <span className="pro-calc-hist-res">= {item.result}</span>
            </button>
          ))}
        </div>
      )}

      <div className={`pro-calc-display-wrap ${resultFlash ? 'is-flash' : ''}`}>
        <div className="pro-calc-display" data-testid="pro-calc-display">
          {display || '0'}
        </div>
      </div>

      {showSci && (
        <div className="pro-calc-sci-grid">
          {EVAL_SCI_KEYS.map((k) => (
            <button
              key={k}
              type="button"
              className={`pro-calc-key sci ${activeKey === k ? 'is-pressed' : ''}`}
              onClick={() => handleKey(k)}
            >
              {k}
            </button>
          ))}
        </div>
      )}

      <div className="pro-calc-grid">
        {mainKeys.map((k) => {
          const isEq = k === '=';
          const isClear = k === 'C' || k === '⌫';
          const isOp = ['÷', '×', '-', '+', '%', '^', '√', 'x²', '(', ')'].includes(k);
          return (
            <button
              key={k}
              type="button"
              className={`pro-calc-key ${isEq ? 'eq' : isClear ? 'clear' : isOp ? 'op' : ''} ${
                activeKey === k ? 'is-pressed' : ''
              }`}
              onClick={() => handleKey(k)}
            >
              {k}
            </button>
          );
        })}
      </div>
    </div>
  );
};
