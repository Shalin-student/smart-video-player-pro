import React, { useEffect, useLayoutEffect, useRef } from 'react';
import { Check, Move, X } from 'lucide-react';
import { ownTouch } from '../app/ownTouch';
import { lineStepOf, measureTextActionBounds } from '../lib/pauseCanvas';
import { DrawStore, Typing, useDraw } from './DrawStore';
import { fieldShift, measuring, TEXT_PAD_X, TEXT_PAD_Y, wrapText } from './text';

interface TypingFieldProps {
  store: DrawStore;
  typing: Typing;
  onPaper: boolean;
  width: number;
  height: number;
  onKey: (event: React.KeyboardEvent<HTMLTextAreaElement>) => void;
}

/** True while Hindi, Gujarati and other keyboards still build a letter: Enter then only accepts the word. */
export const isComposing = (event: React.KeyboardEvent) => event.nativeEvent.isComposing || event.keyCode === 229;

/**
 * Text is typed directly on the page, in the place, size and colour that it will have. The field uses the units of the
 * page and is scaled as a whole, so its font is never below 16px and an iPhone does not zoom in.
 */
export const TypingField: React.FC<TypingFieldProps> = ({ store, typing, onPaper, width, height, onKey }) => {
  const format = useDraw(store, (s) => s.text);
  const color = useDraw(store, (s) => s.color);
  const field = useRef<HTMLTextAreaElement | null>(null);
  const { pageId, actionId, x, y, quiet, value, maxWidth } = typing;

  useEffect(() => {
    store.focusTyping = () => field.current?.focus({ preventScroll: true });
    return () => {
      store.focusTyping = () => {};
    };
  }, [store]);

  useLayoutEffect(() => {
    if (quiet) return;
    field.current?.focus({ preventScroll: true });
    field.current?.setSelectionRange(value.length, value.length);
    field.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    // only for another place, not for every letter
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageId, actionId, x, y, quiet]);

  const step = lineStepOf({ fontSize: format.fontSize, lineStep: typing.lineStep });
  const text = wrapText(value, format, maxWidth);
  const box = measureTextActionBounds({ ...format, id: '', kind: 'text', color, size: 1, x, y, text, lineStep: step }, measuring());
  const free = Math.min(maxWidth, Math.max(onPaper ? 60 : 320, box.w - TEXT_PAD_X * 2 + format.fontSize));

  const drag = (event: React.PointerEvent) => {
    event.preventDefault();
    const start = { x: event.clientX, y: event.clientY };
    const unit = field.current!.getBoundingClientRect().height / field.current!.offsetHeight;
    const move = (e: PointerEvent) => {
      const now = store.get().typing;
      if (now)
        store.set({
          typing: {
            ...now,
            x: Math.max(0, Math.min(width - 60, x + (e.clientX - start.x) / unit)),
            y: Math.max(0, Math.min(height - step, y + (e.clientY - start.y) / unit)),
          },
        });
    };
    const end = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  };

  return (
    <div className="typing-layer" style={{ width, height }}>
      <div
        className={`typing ${format.bgFill ? 'is-boxed' : ''} ${onPaper ? 'is-paper' : ''} ${value ? '' : 'is-empty'}`}
        style={{ left: x, top: y, padding: `${TEXT_PAD_Y}px ${TEXT_PAD_X}px` }}
        data-sheet-ui
      >
        <textarea
          ref={field}
          value={value}
          aria-label="Text"
          data-testid="typing-field"
          spellCheck={false}
          autoComplete="off"
          placeholder={onPaper ? '' : 'Type here…'}
          onChange={(event) => store.type(event.target.value)}
          onKeyDown={(event) => {
            event.stopPropagation();
            if (!isComposing(event)) onKey(event);
          }}
          onKeyUp={(event) => {
            event.stopPropagation();
            onKey(event);
          }}
          style={{
            width: free,
            height: text.split('\n').length * step,
            top: fieldShift(format, step),
            color,
            caretColor: color,
            fontSize: format.fontSize,
            lineHeight: `${step}px`,
            fontWeight: format.bold ? 700 : 500,
            fontStyle: format.italic ? 'italic' : 'normal',
            textAlign: format.align,
            textDecoration: [format.underline && 'underline', format.strikethrough && 'line-through'].filter(Boolean).join(' ') || 'none',
          }}
        />
        {!onPaper && (
          <div className="typing-tools">
            <button ref={ownTouch} type="button" onPointerDown={drag} aria-label="Move the text">
              <Move size={16} />
            </button>
            <button type="button" className="is-yes" onClick={() => store.finishTyping()} title="Place the text (Enter)">
              <Check size={16} /> Place
            </button>
            <button type="button" onClick={store.cancelTyping} aria-label="Throw this text away" title="Throw this text away">
              <X size={16} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
