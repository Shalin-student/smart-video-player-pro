import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Camera, Crop, Image, Trash2 } from 'lucide-react';
import '../../styles/cut.css';
import { ownTouch } from '../../app/ownTouch';
import { boxBetween, Grip, GRIPS, moveBox, sizeBox, Spot } from './box';
import type { Part } from './findBoard';
import type { CutStep } from './useCut';

interface CutBoxProps {
  step: CutStep;
  /** The picture on the screen, or null in the notebook, where it fills the player. */
  picture: HTMLElement | null;
  onTake: (part: Part) => void;
  /** Finds the board, for a box around it. */
  onFindBoard: () => Promise<Part | null>;
  onAllow: () => void;
  onStandIn: () => void;
  onCancel: () => void;
}

interface Place {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** A shorter pull than this was only a tap. */
const SMALLEST_PX = 14;
const BAR_HEIGHT = 58;
const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

/** Where the picture stands: in the same place as before, so that nothing jumps. */
function placeOf(root: HTMLElement, picture: HTMLElement | null, frame: HTMLCanvasElement): Place {
  const all = root.getBoundingClientRect();
  const area = picture?.getBoundingClientRect() ?? all;
  const shape = frame.width / frame.height;
  const width = Math.min(area.width, area.height * shape);
  const height = width / shape;
  return { left: area.left - all.left + (area.width - width) / 2, top: area.top - all.top + (area.height - height) / 2, width, height };
}

const percent = (value: number) => `${value * 100}%`;

/** Like the snipping tool of a computer: pull a box, change it at its handles, and capture it. */
const CutBox: React.FC<CutBoxProps> = ({ step, picture, onTake, onFindBoard, onAllow, onStandIn, onCancel }) => {
  const root = useRef<HTMLDivElement | null>(null);
  const [place, setPlace] = useState<Place | null>(null);
  const [room, setRoom] = useState(0);
  const [box, setBox] = useState<Part | null>(null);
  const [captured, setCaptured] = useState(false);
  /** What the pointer does right now. `before` is the box as it was. */
  const [pull, setPull] = useState<{ id: number; kind: 'new' | 'move' | Grip; from: Spot; before: Part | null } | null>(null);
  const frame = step.kind === 'pull' ? step.frame : null;

  useLayoutEffect(() => {
    const el = root.current;
    if (!el || !frame) return;
    const measure = () => {
      setPlace(placeOf(el, picture, frame));
      setRoom(el.clientHeight);
    };
    measure();
    frame.className = 'cut-frame';
    el.prepend(frame);
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    if (picture) observer.observe(picture);
    return () => {
      observer.disconnect();
      frame.remove();
    };
  }, [frame, picture]);
  useLayoutEffect(() => {
    if (frame && place)
      Object.assign(frame.style, { left: `${place.left}px`, top: `${place.top}px`, width: `${place.width}px`, height: `${place.height}px` });
  }, [frame, place]);

  useEffect(() => ownTouch(root.current), [frame]);

  const capture = () => {
    if (!box || captured) return;
    setCaptured(true);
    onTake(box);
  };
  const act = useRef<(event: KeyboardEvent) => void>(() => {});
  act.current = (event) => {
    const arrow = ARROWS[event.key];
    if (event.key === 'Escape' || event.key === 'Delete' || event.key === 'Backspace') onCancel();
    else if (event.key === 'Enter' || event.key.toLowerCase() === 's') {
      if (event.repeat) return;
      if (box) capture();
      else void onFindBoard().then((board) => board && setBox((old) => old ?? board));
    } else if (arrow && box && place) {
      const [dx, dy] = [(arrow[0] * 4) / place.width, (arrow[1] * 4) / place.height];
      setBox(event.shiftKey ? sizeBox(box, 'se', dx, dy) : moveBox(box, dx, dy));
    }
  };
  useEffect(() => {
    // Nothing else gets the keys: neither the player nor the text in the notebook
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Tab' || /^F\d/.test(event.key)) return;
      if ((event.key === 'Enter' || event.key === ' ') && event.target instanceof HTMLButtonElement && root.current?.contains(event.target)) return;
      event.stopPropagation();
      event.preventDefault();
      if (event.type === 'keydown') act.current(event);
    };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('keyup', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('keyup', onKey, true);
    };
  }, []);

  if (step.kind === 'ask')
    return (
      <div ref={root} className="cut is-asking" data-testid="cut">
        <div className="cut-ask" role="dialog" aria-label="Show the picture">
          <h2>
            <Camera size={22} /> {step.canShow ? 'One click, then you can cut' : 'Only the title picture'}
          </h2>
          <p>
            {step.canShow
              ? 'This website hides its picture from other apps. Your browser can show it: allow this tab once. The picture stays on your computer.'
              : 'This website hides its picture from other apps, and a phone cannot show it. Your notebook gets its title picture, with a time that leads back here.'}
          </p>
          <div>
            {step.canShow && (
              <button type="button" className="btn is-yellow" onClick={onAllow}>
                <Camera size={17} /> Show the picture
              </button>
            )}
            <button type="button" className={`btn ${step.canShow ? '' : 'is-yellow'}`} onClick={onStandIn}>
              <Image size={17} /> {step.canShow ? 'Only its title picture' : 'Take it'}
            </button>
            <button type="button" className="btn is-icon" onClick={onCancel} aria-label="Delete">
              <Trash2 size={18} />
            </button>
          </div>
        </div>
      </div>
    );

  const spotOf = (event: React.PointerEvent): Spot => {
    const all = root.current!.getBoundingClientRect();
    return { x: (event.clientX - all.left - place!.left) / place!.width, y: (event.clientY - all.top - place!.top) / place!.height };
  };
  const onDown = (event: React.PointerEvent<HTMLDivElement>) => {
    const target = event.target as Element;
    if (event.button !== 0 || pull || captured || !place || target.closest('button')) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const grip = target.closest<HTMLElement>('[data-grip]')?.dataset.grip as Grip | undefined;
    setPull({ id: event.pointerId, kind: grip ?? (target.closest('.cut-box') ? 'move' : 'new'), from: spotOf(event), before: box });
  };
  const onMove = (event: React.PointerEvent) => {
    if (!pull || event.pointerId !== pull.id) return;
    const at = spotOf(event);
    const { kind, from, before } = pull;
    if (kind === 'new' || !before) setBox(boxBetween(from, at));
    else if (kind === 'move') setBox(moveBox(before, at.x - from.x, at.y - from.y));
    else setBox(sizeBox(before, kind, at.x - from.x, at.y - from.y));
  };
  const onUp = (event: React.PointerEvent) => {
    if (!pull || event.pointerId !== pull.id) return;
    setPull(null);
    if (box && place && (box.w * place.width < SMALLEST_PX || box.h * place.height < SMALLEST_PX)) setBox(pull.before);
  };

  // The buttons stand below the box, or in it where there is no room below
  const bottom = place && box ? place.top + (box.y + box.h) * place.height : room;
  const barTop = Math.min(bottom + 14, room - BAR_HEIGHT - 10);
  const middle = place ? place.left + (box ? box.x + box.w / 2 : 0.5) * place.width : 0;

  return (
    <div
      ref={root}
      className={`cut ${picture ? '' : 'is-large'} ${box ? '' : 'is-empty'}`}
      data-testid="cut"
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      onContextMenu={(event) => event.preventDefault()}
    >
      {place && (
        <div className="cut-picture" style={place}>
          {box && (
            <div
              className={`cut-box ${captured ? 'is-captured' : ''}`}
              data-testid="cut-box"
              style={{ left: percent(box.x), top: percent(box.y), width: percent(box.w), height: percent(box.h) }}
            >
              {GRIPS.map((grip) => (
                <i key={grip} className="cut-grip" data-grip={grip} />
              ))}
            </div>
          )}
        </div>
      )}
      {place && !pull && !captured && (
        <div className="cut-bar" style={{ top: barTop, '--middle': `${middle}px` } as React.CSSProperties}>
          {box ? (
            <button type="button" className="btn is-yellow" onClick={capture} title="Enter">
              <Camera size={18} /> Capture
            </button>
          ) : (
            <b>
              <Crop size={18} /> Pull a box
            </b>
          )}
          <button type="button" className="btn is-icon" onClick={onCancel} aria-label="Delete" title="Delete (Esc)">
            <Trash2 size={19} />
          </button>
        </div>
      )}
    </div>
  );
};

export default CutBox;
