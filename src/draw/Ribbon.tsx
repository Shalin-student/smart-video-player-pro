import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  ALargeSmall,
  ChevronDown,
  Eraser,
  Hand,
  Highlighter,
  MoreHorizontal,
  PaintBucket,
  Paintbrush,
  Pencil,
  Pipette,
  Redo2,
  Shapes,
  SquareDashed,
  Trash2,
  Type,
  Undo2,
  ZoomIn,
} from 'lucide-react';
import { PaintShapeGlyph } from '../components/PaintShapeGlyph';
import { isShapeTool, PaintTool, SHAPE_LABELS, ShapeKind } from '../lib/pauseCanvas';
import { endOf, useFolds } from '../app/useFolds';
import { useMedia } from '../app/useMedia';
import { isApp } from '../phone/bridge';
import { Popover } from '../player/Popover';
import '../styles/draw.css';
import { DrawStore, useDraw } from './DrawStore';
import { BrushPanel, Palette, ShapePanel, Sliders, TextTools } from './panels';

export interface RibbonItem {
  id: string;
  label: string;
  /** Key on the keyboard. */
  hint?: string;
  icon: React.ReactNode;
  /** When the bar gets short, items with a high number move into the More menu first. */
  rank: number;
  run?: () => void;
  panel?: (close: () => void) => React.ReactNode;
  active?: boolean;
  disabled?: boolean;
  badge?: number | 'dot';
  /** Shown next to the icon when there is much room. */
  text?: string;
  strong?: boolean;
}

/**
 * Where the tools are. `full`: one large row with everything, like in a paint program. `row`: one row of large buttons.
 * `bars`: above and below the page (phone). `columns`: left and right of it (phone held sideways).
 */
export type RibbonRoom = 'full' | 'row' | 'bars' | 'columns';

interface RibbonProps {
  store: DrawStore;
  label: string;
  /** On the picture of a video, or on paper. */
  on: 'video' | 'paper';
  lead: { label: string; text: string; icon: React.ReactNode; run: () => void };
  actions: RibbonItem[];
  onRoom: (room: RibbonRoom) => void;
}

const FULL_FROM = 1250;
const ROW_FROM = 680;
const LOW = 480;
/** What the large row gives up, one after the other, until everything has its place. In the row of large buttons, one more goes into the More menu each time. */
const FOLDS = { words: 1, gaps: 2, lastWord: 3 };

const QUICK_SHAPES: ShapeKind[] = ['line', 'dashedLine', 'arrow', 'doubleArrow', 'circle', 'rect', 'roundRect', 'triangle', 'diamond', 'axes'];
const FILL_NAMES = { none: 'outline', soft: 'light', solid: 'full' } as const;
const NEXT_FILL = { none: 'soft', soft: 'solid', solid: 'none' } as const;

/** What stays in the bar and what moves into the More menu. */
function share(items: RibbonItem[], places: number): [RibbonItem[], RibbonItem[]] {
  if (items.length <= places) return [items, []];
  const stay = new Set([...items].sort((a, b) => a.rank - b.rank).slice(0, Math.max(0, places)));
  return [items.filter((item) => stay.has(item)), items.filter((item) => !stay.has(item))];
}

/** A click on a tool must not take the keyboard away from the text that is being typed. */
const keepTyping = (event: React.MouseEvent) => {
  if (!(event.target as Element).closest('input, select, textarea')) event.preventDefault();
};

function useTools(store: DrawStore, on: 'video' | 'paper', sliders: boolean): { tools: RibbonItem[]; history: RibbonItem[] } {
  const tool = useDraw(store, (s) => s.tool);
  const color = useDraw(store, (s) => s.color);
  const size = useDraw(store, (s) => s.size);
  const typing = useDraw(store, (s) => s.typing !== null);
  const canUndo = useDraw(store, (s) => s.canUndo);
  const canRedo = useDraw(store, (s) => s.canRedo);
  const penSeen = useDraw(store, (s) => s.penSeen);
  const fingerDraws = useDraw(store, (s) => s.fingerDraws);
  const empty = useDraw(store, (s) => s.pages.every((page) => page.actions.length === 0));

  const simple = (id: PaintTool, label: string, icon: React.ReactNode, rank: number, hint?: string): RibbonItem => ({
    id,
    label,
    icon,
    rank,
    hint,
    active: tool === id,
    run: () => store.toggleTool(id),
  });
  const video = on === 'video';
  const tools: RibbonItem[] = [
    simple('select', 'Select', <SquareDashed size={19} />, 3, 'move, resize, copy'),
    simple('pen', 'Pen', <Pencil size={19} />, 1),
    {
      id: 'brushes',
      label: 'Brushes',
      icon: (
        <span className="tool-brush">
          <Paintbrush size={19} />
          <i style={{ background: color, height: Math.max(3, Math.min(8, size / 2.4)) }} />
        </span>
      ),
      rank: 2,
      panel: (close) => <BrushPanel store={store} sliders={sliders} onPicked={close} />,
    },
    ...(video ? [] : [simple('highlighter', 'Highlighter', <Highlighter size={19} />, 4)]),
    simple('eraser', 'Eraser', <Eraser size={19} />, 1),
    ...(video ? [{ ...simple('text', 'Text', <Type size={19} />, 2, 'Tab'), active: tool === 'text' || typing }] : []),
    {
      id: 'shapes',
      label: 'Shapes',
      icon: isShapeTool(tool) ? <PaintShapeGlyph kind={tool} size={19} /> : <Shapes size={19} />,
      rank: 3,
      active: isShapeTool(tool),
      panel: (close) => <ShapePanel store={store} onPicked={close} />,
    },
    simple('fill', 'Fill', <PaintBucket size={19} />, 5, 'inside a closed shape'),
    {
      id: 'colours',
      label: 'Colour',
      icon: <span className="tool-color" style={{ background: color }} />,
      rank: 1,
      panel: (close) => <Palette store={store} onPicked={close} />,
    },
    ...(video
      ? [simple('eyedropper', 'Pick a colour', <Pipette size={19} />, 7, 'from the picture'), simple('zoom', 'Zoom', <ZoomIn size={19} />, 7)]
      : [{ id: 'text', label: 'Text style', icon: <ALargeSmall size={21} />, rank: 4, panel: () => <TextTools store={store} /> }]),
    ...(penSeen
      ? [
          {
            id: 'finger',
            label: 'Draw with finger',
            icon: <Hand size={19} />,
            rank: 8,
            active: fingerDraws,
            run: () => store.set({ fingerDraws: !fingerDraws }),
          },
        ]
      : []),
  ];
  const history: RibbonItem[] = [
    { id: 'undo', label: 'Undo', hint: 'Ctrl+Z', icon: <Undo2 size={19} />, rank: 1, disabled: !canUndo, run: store.undo },
    { id: 'redo', label: 'Redo', hint: 'Ctrl+Y', icon: <Redo2 size={19} />, rank: 3, disabled: !canRedo, run: store.redo },
    ...(video
      ? [{ id: 'clear', label: 'Clear everything', icon: <Trash2 size={18} />, rank: 6, disabled: empty, run: () => store.clearPage() }]
      : []),
  ];
  return { tools, history };
}

export const Ribbon: React.FC<RibbonProps> = ({ store, label, on, lead, actions, onRoom }) => {
  const root = useRef<HTMLDivElement | null>(null);
  const [area, setArea] = useState<{ width: number; height: number } | null>(null);
  useLayoutEffect(() => {
    const el = root.current!;
    const measure = () => el.clientWidth > 0 && setArea({ width: el.clientWidth, height: el.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const coarse = useMedia('(pointer: coarse)') || isApp;
  const { width, height } = area ?? { width: 1280, height: 720 };
  const room: RibbonRoom = height < LOW ? 'columns' : width < ROW_FROM ? 'bars' : width < FULL_FROM || coarse ? 'row' : 'full';
  const measured = area !== null;
  useLayoutEffect(() => {
    if (measured) onRoom(room);
  }, [room, measured, onRoom]);

  const [open, setOpen] = useState<string | null>(null);
  const close = useCallback(() => setOpen(null), []);
  useEffect(() => close(), [room, close]);
  useEffect(() => {
    if (!open) return;
    const onDown = (event: PointerEvent) => {
      if (!(event.target as Element).closest?.('[data-stage-menu]')) close();
    };
    window.addEventListener('pointerdown', onDown, true);
    return () => window.removeEventListener('pointerdown', onDown, true);
  }, [open, close]);

  const small = room === 'bars' || room === 'columns';
  const { tools, history } = useTools(store, on, small);

  const folds = useFolds(
    () => {
      const row = root.current?.querySelector('.ribbon-bar:is(.is-full, .is-row)');
      return Boolean(row?.lastElementChild) && row!.lastElementChild!.getBoundingClientRect().right > endOf(row!) + 0.5;
    },
    `${room} ${width} ${actions.length}`,
    FOLDS.lastWord
  );
  const hasWord = (item: RibbonItem) => room === 'full' && (folds < FOLDS.words || (Boolean(item.strong) && folds < FOLDS.lastWord));

  const button = (item: RibbonItem, rest: RibbonItem[] = []) => {
    // A panel of something inside the More menu opens at the More button
    const shown = item.id === open ? item : item.id === 'more' ? rest.find((other) => other.id === open) : undefined;
    return (
      <span key={item.id} className="tool-anchor" data-stage-menu={shown ? '' : undefined}>
        <button
          type="button"
          className={`tool ${item.strong ? 'is-strong' : ''}`}
          title={item.hint ? `${item.label} (${item.hint})` : item.label}
          aria-label={item.label}
          aria-pressed={item.panel ? undefined : item.active}
          aria-expanded={item.panel ? Boolean(shown) : undefined}
          data-active={item.active ? '' : undefined}
          data-testid={`tool-${item.id}`}
          disabled={item.disabled}
          onClick={() => {
            if (item.panel) setOpen(shown ? null : item.id);
            else {
              close();
              item.run?.();
            }
          }}
        >
          {item.icon}
          {item.text && hasWord(item) && <span className="tool-text">{item.text}</span>}
          {item.badge !== undefined && item.badge !== 0 && (
            <b className={`tool-badge num ${item.badge === 'dot' ? 'is-dot' : ''}`}>{item.badge === 'dot' ? '' : item.badge}</b>
          )}
        </button>
        {shown?.panel && (
          <Popover label={shown.label} below={!small} onClose={close}>
            <div className="popover-head">{shown.label}</div>
            {shown.panel(close)}
          </Popover>
        )}
      </span>
    );
  };

  const more = (rest: RibbonItem[]) =>
    rest.length > 0 &&
    button(
      {
        id: 'more',
        label: 'More tools',
        icon: <MoreHorizontal size={21} />,
        rank: 0,
        panel: () => (
          <div className="more-grid">
            {rest.map((item) => (
              <button
                key={item.id}
                type="button"
                disabled={item.disabled}
                aria-pressed={item.active}
                data-testid={`tool-${item.id}`}
                onClick={() => {
                  if (item.panel) setOpen(item.id);
                  else {
                    close();
                    item.run?.();
                  }
                }}
              >
                {item.icon}
                {item.label}
              </button>
            ))}
          </div>
        ),
      },
      rest
    );

  const leadButton = (
    <button type="button" className="btn is-mint ribbon-lead" title={lead.label} aria-label={lead.label} onClick={lead.run} data-testid="ribbon-lead">
      {lead.icon}
      <span>{lead.text}</span>
    </button>
  );

  const bar = (place: string, content: React.ReactNode) => (
    <div className={`ribbon-bar is-${place}`} role="toolbar" aria-label={label} onMouseDown={keepTyping}>
      {content}
    </div>
  );

  let content: React.ReactNode;
  if (room === 'full') {
    content = bar(
      folds < FOLDS.gaps ? 'full' : 'full is-tight',
      <FullRibbon store={store} on={on} lead={leadButton} tools={tools} history={history} actions={actions} button={button} />
    );
  } else if (room === 'row') {
    const slot = coarse ? 47 : 43;
    const all = [...tools, ...history, ...actions];
    const places = Math.floor((width - 122) / slot) - folds;
    const [shown, rest] = share(all, all.length <= places ? places : places - 1);
    const part = (items: RibbonItem[]) => shown.filter((item) => items.includes(item)).map((item) => button(item));
    content = bar(
      'row',
      <>
        {leadButton}
        {part(tools)}
        <span className="ribbon-line" />
        {part(history)}
        <span className="ribbon-space" />
        {part(actions)}
        {more(rest)}
      </>
    );
  } else {
    const slot = 44;
    const [shownTools, restTools] = share(tools, Math.floor((room === 'bars' ? width : height) / slot));
    const others = [...history, ...actions];
    // At the top there is a gap of 3 between the tools, and the first button. On the smallest phones it has no word (draw.css).
    const places = room === 'bars' ? Math.floor((width - (width > 350 ? 108 : 66)) / (slot + 3)) : Math.floor((height - 56) / slot);
    const [shown, rest] = share(others, others.length <= places && restTools.length === 0 ? places : places - 1);
    content = (
      <>
        {bar(
          room === 'bars' ? 'top' : 'right',
          <>
            {leadButton}
            {shown.filter((item) => history.includes(item)).map((item) => button(item))}
            <span className="ribbon-space" />
            {shown.filter((item) => actions.includes(item)).map((item) => button(item))}
            {more([...restTools, ...rest])}
          </>
        )}
        {bar(
          room === 'bars' ? 'bottom' : 'left',
          shownTools.map((item) => button(item))
        )}
      </>
    );
  }

  const copying = useDraw(store, (s) => s.copying);
  const drawing = useDraw(store, (s) => s.tool === 'pen' || s.tool === 'highlighter' || s.tool === 'eraser' || isShapeTool(s.tool));
  return (
    <div ref={root} className="ribbon" data-room={room}>
      {measured && content}
      {measured && !small && drawing && <Sliders store={store} upright />}
      {copying && (
        <div className="draw-hint" role="status">
          <Hand size={17} /> Pull anything to make a copy of it
        </div>
      )}
    </div>
  );
};

interface FullRibbonProps {
  store: DrawStore;
  on: 'video' | 'paper';
  lead: React.ReactNode;
  tools: RibbonItem[];
  history: RibbonItem[];
  actions: RibbonItem[];
  button: (item: RibbonItem) => React.ReactNode;
}

/** One large row with everything in it, for a computer. */
const FullRibbon: React.FC<FullRibbonProps> = ({ store, on, lead, tools, history, actions, button }) => {
  const tool = useDraw(store, (s) => s.tool);
  const color = useDraw(store, (s) => s.color);
  const fill = useDraw(store, (s) => s.fill);
  const by = (...ids: string[]) => tools.filter((item) => ids.includes(item.id));
  const group = (name: string, className: string, content: React.ReactNode) => (
    <div className="ribbon-group">
      <div className={className}>{content}</div>
      <small>{name}</small>
    </div>
  );
  return (
    <>
      {lead}
      {group('Select', 'ribbon-tall', by('select').map(button))}
      {group(
        'Tools',
        'ribbon-grid',
        by('pen', 'highlighter', 'fill', 'text', 'eraser', 'eyedropper', 'zoom')
          .filter((item) => on === 'video' || item.id !== 'text')
          .map(button)
      )}
      {group('Brushes', 'ribbon-tall', by('brushes').map(button))}
      {group(
        'Shapes',
        'ribbon-shapes',
        <>
          <div className="ribbon-grid is-shapes">
            {QUICK_SHAPES.map((kind) => (
              <button
                key={kind}
                type="button"
                className="tool"
                title={SHAPE_LABELS[kind]}
                aria-label={SHAPE_LABELS[kind]}
                aria-pressed={tool === kind}
                data-testid={`shape-${kind}`}
                onClick={() => store.toggleTool(kind)}
              >
                <PaintShapeGlyph kind={kind} size={16} />
              </button>
            ))}
          </div>
          <div className="ribbon-grid is-single">
            {by('shapes').map((item) => button({ ...item, label: 'All 24 shapes', active: false, icon: <ChevronDown size={16} /> }))}
            <button
              type="button"
              className="tool"
              data-active={fill === 'none' ? undefined : ''}
              title={`Fill of new shapes: ${FILL_NAMES[fill]}`}
              aria-label={`Fill of new shapes: ${FILL_NAMES[fill]}`}
              onClick={() => store.set({ fill: NEXT_FILL[fill] })}
            >
              <PaintBucket size={15} />
            </button>
          </div>
        </>
      )}
      {group(
        'Colours',
        'ribbon-colors',
        <>
          <span className="ribbon-color" style={{ background: color }} title={color.toUpperCase()} />
          <Palette store={store} />
        </>
      )}
      {on === 'paper' && group('Text', 'ribbon-text', <TextTools store={store} />)}
      {group('History', `ribbon-grid ${history.length > 2 ? '' : 'is-single'}`, history.map(button))}
      <span className="ribbon-space" />
      <div className="ribbon-actions">{actions.map(button)}</div>
    </>
  );
};
