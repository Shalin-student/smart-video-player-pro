import React, { useLayoutEffect, useRef } from 'react';
import { AlignCenter, AlignLeft, AlignRight, Bold, Highlighter, Italic, Strikethrough, Underline } from 'lucide-react';
import { PaintShapeGlyph } from '../components/PaintShapeGlyph';
import {
  BrushStyle,
  drawActionOnContext,
  MS_PAINT_BRUSHES,
  PAINT_COLORS_ROW1,
  PAINT_COLORS_ROW2,
  SHAPE_KINDS,
  SHAPE_LABELS,
  ShapeFillMode,
} from '../lib/pauseCanvas';
import { DrawStore, useDraw } from './DrawStore';

/* ---------- Brushes ---------- */

const WAVE = Array.from({ length: 34 }, (_, i) => ({ x: 6 + i * 2.7, y: 12 + Math.sin(i / 4.4) * 5 }));

/** A real line of this brush, drawn by the same code as on the page. */
const BrushLine: React.FC<{ brush: BrushStyle; opacity: number }> = ({ brush, opacity }) => {
  const canvas = useRef<HTMLCanvasElement | null>(null);
  useLayoutEffect(() => {
    const el = canvas.current!;
    const ctx = el.getContext('2d')!;
    ctx.clearRect(0, 0, el.width, el.height);
    drawActionOnContext(
      ctx,
      { id: '', kind: 'pen', brushStyle: brush, color: getComputedStyle(el).color, size: 5, opacity: opacity / 100, points: WAVE },
      2,
      2
    );
  });
  return <canvas ref={canvas} width={204} height={48} />;
};

const SIZE = { min: 1, max: 40 };

export const Sliders: React.FC<{ store: DrawStore; upright?: boolean }> = ({ store, upright }) => {
  const size = useDraw(store, (s) => s.size);
  const opacity = useDraw(store, (s) => s.opacity);
  const color = useDraw(store, (s) => (s.tool === 'eraser' ? '#ffffff' : s.color));
  const fill = (value: number, min: number, max: number) => ({ '--fill': `${((value - min) / (max - min)) * 100}%` }) as React.CSSProperties;
  return (
    <div className={`draw-sliders ${upright ? 'is-upright' : ''}`} data-testid="draw-sliders">
      <label className="draw-slider">
        <span className="draw-dot">
          <i style={{ width: Math.min(24, 3 + size * 0.6), height: Math.min(24, 3 + size * 0.6), background: color, opacity: opacity / 100 }} />
        </span>
        <input
          type="range"
          aria-label="Size"
          min={SIZE.min}
          max={SIZE.max}
          value={size}
          style={fill(size, SIZE.min, SIZE.max)}
          onChange={(event) => store.set({ size: Number(event.target.value) })}
        />
        <b className="num">{size}</b>
      </label>
      <label className="draw-slider">
        <span className="draw-dot is-checked">
          <i style={{ width: 20, height: 20, background: color, opacity: opacity / 100 }} />
        </span>
        <input
          type="range"
          aria-label="Opacity"
          min={10}
          max={100}
          step={5}
          value={opacity}
          style={fill(opacity, 10, 100)}
          onChange={(event) => store.set({ opacity: Number(event.target.value) })}
        />
        <b className="num">{opacity}%</b>
      </label>
    </div>
  );
};

export const BrushPanel: React.FC<{ store: DrawStore; sliders: boolean; onPicked: () => void }> = ({ store, sliders, onPicked }) => {
  const brush = useDraw(store, (s) => s.brush);
  return (
    <>
      {sliders && <Sliders store={store} />}
      <div className="brushes" role="group" aria-label="Brushes">
        {MS_PAINT_BRUSHES.map(({ id, label, defaultOpacity }) => (
          <button
            key={id}
            type="button"
            aria-pressed={brush === id}
            data-testid={`brush-${id}`}
            onClick={() => {
              store.setBrush(id);
              onPicked();
            }}
          >
            <span>{label}</span>
            <BrushLine brush={id} opacity={defaultOpacity} />
          </button>
        ))}
      </div>
    </>
  );
};

/* ---------- Shapes ---------- */

const FILLS: { id: ShapeFillMode; label: string }[] = [
  { id: 'none', label: 'Outline' },
  { id: 'soft', label: 'Light fill' },
  { id: 'solid', label: 'Full fill' },
];

export const ShapePanel: React.FC<{ store: DrawStore; onPicked: () => void }> = ({ store, onPicked }) => {
  const tool = useDraw(store, (s) => s.tool);
  const fill = useDraw(store, (s) => s.fill);
  return (
    <>
      <div className="shapes" role="group" aria-label="Shapes">
        {SHAPE_KINDS.map((kind) => (
          <button
            key={kind}
            type="button"
            className="tool"
            title={SHAPE_LABELS[kind]}
            aria-label={SHAPE_LABELS[kind]}
            aria-pressed={tool === kind}
            data-testid={`shape-${kind}`}
            onClick={() => {
              store.setTool(kind);
              onPicked();
            }}
          >
            <PaintShapeGlyph kind={kind} size={20} />
          </button>
        ))}
      </div>
      <div className="segment is-full" role="group" aria-label="Fill of new shapes">
        {FILLS.map(({ id, label }) => (
          <button key={id} type="button" aria-pressed={fill === id} onClick={() => store.set({ fill: id })}>
            {label}
          </button>
        ))}
      </div>
    </>
  );
};

/* ---------- Colours ---------- */

const PALETTE = [...PAINT_COLORS_ROW1, ...PAINT_COLORS_ROW2];
const COLOR_NAMES: Record<string, string> = {
  '#000000': 'Black',
  '#7f7f7f': 'Grey',
  '#880015': 'Dark red',
  '#ef4444': 'Red',
  '#f97316': 'Orange',
  '#ffe033': 'Yellow',
  '#22c55e': 'Green',
  '#0ea5e9': 'Sky blue',
  '#3b82f6': 'Blue',
  '#a855f7': 'Purple',
  '#ffffff': 'White',
  '#cbd5e1': 'Light grey',
  '#b45309': 'Brown',
  '#f472b6': 'Pink',
  '#fbbf24': 'Gold',
  '#fef08a': 'Light yellow',
  '#a3e635': 'Lime',
  '#67e8f9': 'Light blue',
  '#93c5fd': 'Pale blue',
  '#d8b4fe': 'Lavender',
};

export const Palette: React.FC<{ store: DrawStore; onPicked?: () => void }> = ({ store, onPicked }) => {
  const color = useDraw(store, (s) => s.color);
  return (
    <div className="palette" role="group" aria-label="Colours">
      {PALETTE.map((hex) => (
        <button
          key={hex}
          type="button"
          style={{ background: hex }}
          title={COLOR_NAMES[hex]}
          aria-label={COLOR_NAMES[hex]}
          aria-pressed={color.toLowerCase() === hex}
          onClick={() => {
            store.setColor(hex);
            onPicked?.();
          }}
        />
      ))}
      <label className="palette-more" title="Any other colour">
        <input
          type="color"
          value={color}
          aria-label="Any other colour"
          onChange={(event) => store.setColor(event.target.value)}
          onBlur={() => store.focusTyping()}
        />
      </label>
    </div>
  );
};

/* ---------- Text ---------- */

const TEXT_SIZES = [16, 20, 24, 28, 32, 36, 40, 48, 56, 72, 96];
const ALIGN = { left: AlignLeft, center: AlignCenter, right: AlignRight } as const;
const NEXT_ALIGN = { left: 'center', center: 'right', right: 'left' } as const;

export const TextTools: React.FC<{ store: DrawStore }> = ({ store }) => {
  const text = useDraw(store, (s) => s.text);
  const AlignIcon = ALIGN[text.align];
  const nextSize = (direction: 1 | -1) => {
    const sizes = direction > 0 ? TEXT_SIZES : [...TEXT_SIZES].reverse();
    store.setText({ fontSize: sizes.find((size) => (size - text.fontSize) * direction > 0) ?? text.fontSize });
  };
  const styles = [
    { key: 'bold', label: 'Bold', icon: <Bold size={17} /> },
    { key: 'italic', label: 'Italic', icon: <Italic size={17} /> },
    { key: 'underline', label: 'Underline', icon: <Underline size={17} /> },
    { key: 'strikethrough', label: 'Strikethrough', icon: <Strikethrough size={17} /> },
    { key: 'bgFill', label: 'Background behind the text', icon: <Highlighter size={17} /> },
  ] as const;
  return (
    <div className="text-tools" role="group" aria-label="Text">
      <div className="text-size">
        <button type="button" className="tool" aria-label="Smaller text" title="Smaller text" data-testid="text-smaller" onClick={() => nextSize(-1)}>
          A−
        </button>
        <select
          value={text.fontSize}
          aria-label="Text size"
          onChange={(event) => {
            store.setText({ fontSize: Number(event.target.value) });
            store.focusTyping();
          }}
        >
          {[...new Set([...TEXT_SIZES, text.fontSize])]
            .sort((a, b) => a - b)
            .map((size) => (
              <option key={size}>{size}</option>
            ))}
        </select>
        <button type="button" className="tool" aria-label="Larger text" title="Larger text" data-testid="text-larger" onClick={() => nextSize(1)}>
          A+
        </button>
      </div>
      <div className="text-styles">
        {styles.map(({ key, label, icon }) => (
          <button
            key={key}
            type="button"
            className="tool"
            title={label}
            aria-label={label}
            aria-pressed={text[key]}
            data-testid={`text-${key}`}
            onClick={() => store.setText({ [key]: !text[key] })}
          >
            {icon}
          </button>
        ))}
        <button
          type="button"
          className="tool"
          title={`Alignment: ${text.align}`}
          aria-label={`Alignment: ${text.align}`}
          onClick={() => store.setText({ align: NEXT_ALIGN[text.align] })}
        >
          <AlignIcon size={17} />
        </button>
      </div>
    </div>
  );
};
