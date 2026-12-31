import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy, GripHorizontal, X } from 'lucide-react';
import { ownTouch } from '../app/ownTouch';
import { evaluateMathExpression } from '../lib/pauseCanvas';
import { isTyping } from '../player/keys';
import { useDrag } from '../player/useDrag';
import { useFlash } from '../player/useFlash';
import '../styles/draw.css';

const KEYS = ['C', '⌫', '(', ')', '7', '8', '9', '÷', '4', '5', '6', '×', '1', '2', '3', '-', '0', '.', '%', '+', '√', 'x²', '^', '='];
const MORE_KEYS = ['1/x', 'π', '±', 'log', 'sin', 'cos', 'tan'];
/** Keys of the keyboard that stand for another one of the calculator. */
const SAME: Record<string, string> = { Enter: '=', Backspace: '⌫', Delete: 'C', c: 'C', C: 'C', '*': '×', x: '×', '/': '÷', ',': '.' };

const inDegrees = (n: number) => (n * Math.PI) / 180;
const ONE_NUMBER: Record<string, { run: (n: number) => number; name: (n: string) => string }> = {
  '√': { run: Math.sqrt, name: (n) => `√(${n})` },
  'x²': { run: (n) => n * n, name: (n) => `(${n})²` },
  '1/x': { run: (n) => 1 / n, name: (n) => `1÷(${n})` },
  '±': { run: (n) => -n, name: (n) => `-(${n})` },
  log: { run: Math.log10, name: (n) => `log(${n})` },
  sin: { run: (n) => Math.sin(inDegrees(n)), name: (n) => `sin(${n})` },
  cos: { run: (n) => Math.cos(inDegrees(n)), name: (n) => `cos(${n})` },
  tan: { run: (n) => (n % 180 === 90 || n % 180 === -90 ? NaN : Math.tan(inDegrees(n))), name: (n) => `tan(${n})` },
};
const tidy = (n: number) => (Number.isFinite(n) ? String(Math.round(n * 1e10) / 1e10) : 'Error');

/** Small calculator over the video or the notebook. Works with its buttons and with the keyboard. */
export const Calculator: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const [sum, setSum] = useState('');
  const [history, setHistory] = useState<{ sum: string; result: string }[]>([]);
  const [more, setMore] = useState(false);
  const [pressed, flash] = useFlash<string>(130);
  const [copied, flashCopied] = useFlash<boolean>(1200);
  const card = useRef<HTMLDivElement | null>(null);
  const drag = useDrag(card, 'window');

  const press = (key: string) => {
    flash(key);
    const finish = (name: string, result: string) => {
      if (result !== 'Error') setHistory((old) => [{ sum: name, result }, ...old.slice(0, 5)]);
      setSum(result);
    };
    const one = ONE_NUMBER[key];
    if (key === 'C') setSum('');
    else if (key === '⌫') setSum(sum === 'Error' ? '' : sum.slice(0, -1));
    else if (key === '=') sum.trim() && finish(sum, evaluateMathExpression(sum));
    else if (one) finish(one.name(sum || '0'), tidy(one.run(Number(evaluateMathExpression(sum || '0')))));
    else setSum((sum === 'Error' ? '' : sum) + (key === 'π' ? '3.14159265' : key));
  };

  const copy = () => {
    void navigator.clipboard?.writeText(sum || '0').catch(() => {});
    flashCopied(true);
  };

  const latest = useRef({ press, copy, onClose });
  latest.current = { press, copy, onClose };
  useEffect(() => {
    // The keyboard belongs to the calculator until the student clicks into a text again
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    const onKey = (event: KeyboardEvent) => {
      if (isTyping(event)) return;
      const command = event.ctrlKey || event.metaKey;
      if (command && event.key.toLowerCase() === 'c') latest.current.copy();
      else if (command || event.altKey || event.key === 'Tab') return;
      else if (event.key === 'Escape') latest.current.onClose();
      else if (event.key in SAME) latest.current.press(SAME[event.key]);
      else if (/^[0-9.()+\-%^=]$/.test(event.key)) latest.current.press(event.key);
      else if (event.key.length !== 1) return;
      event.preventDefault();
      event.stopPropagation();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  const key = (name: string) => (
    <button
      key={name}
      type="button"
      data-pressed={pressed === name ? '' : undefined}
      className={name === '=' ? 'is-equals' : name === 'C' || name === '⌫' ? 'is-clear' : /^[0-9.]$/.test(name) ? '' : 'is-sign'}
      onClick={() => press(name)}
    >
      {name}
    </button>
  );

  return (
    <div
      ref={card}
      className="calc"
      role="dialog"
      aria-label="Calculator"
      data-testid="calculator"
      data-own-scroll
      style={drag.place ? { left: drag.place.x, top: drag.place.y, right: 'auto' } : undefined}
    >
      <div ref={ownTouch} className="calc-head" onPointerDown={drag.startDrag}>
        <GripHorizontal size={16} />
        <strong>Calculator</strong>
        <button type="button" aria-pressed={more} title="More functions" onClick={() => setMore(!more)}>
          fx
        </button>
        <button type="button" aria-label="Copy the result" title="Copy the result (Ctrl+C)" onClick={copy}>
          {copied ? <Check size={16} /> : <Copy size={16} />}
        </button>
        <button type="button" aria-label="Close the calculator" title="Close (Esc)" onClick={onClose}>
          <X size={17} />
        </button>
      </div>
      {history.length > 0 && (
        <div className="calc-history">
          {history.map((item, i) => (
            <button key={i} type="button" title="Use this result" onClick={() => setSum(item.result)}>
              <span className="is-cut">{item.sum}</span> <b>= {item.result}</b>
            </button>
          ))}
        </div>
      )}
      <output className="calc-sum num" data-testid="calculator-sum">
        {sum || '0'}
      </output>
      {more && <div className="calc-keys">{MORE_KEYS.map(key)}</div>}
      <div className="calc-keys">{KEYS.map(key)}</div>
    </div>
  );
};
