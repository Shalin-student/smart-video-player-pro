import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Camera, Crop, Image, Maximize, X } from 'lucide-react';
import '../../styles/cut.css';
import type { Part } from './findBoard';
import type { CutStep, Place } from './useCut';

interface CutBoxProps {
  step: CutStep;
  phone: boolean;
  /** The picture on the screen, or null in the notebook, where it fills the player. */
  picture: HTMLElement | null;
  /** Without a part: the whole board. */
  onTake: (part: Part | null, place: Place) => void;
  onAllow: () => void;
  onStandIn: () => void;
  onCancel: () => void;
}

/** A shorter pull than this was only a tap. */
const SMALLEST_PX = 14;

/** Where the picture stands: in the same place as before, so that nothing jumps. */
function placeOf(root: HTMLElement, picture: HTMLElement | null, frame: HTMLCanvasElement): Place {
  const all = root.getBoundingClientRect();
  const area = picture?.getBoundingClientRect() ?? all;
  const shape = frame.width / frame.height;
  const width = Math.min(area.width, area.height * shape);
  const height = width / shape;
  return { left: area.left - all.left + (area.width - width) / 2, top: area.top - all.top + (area.height - height) / 2, width, height };
}

const CutBox: React.FC<CutBoxProps> = ({ step, phone, picture, onTake, onAllow, onStandIn, onCancel }) => {
  const root = useRef<HTMLDivElement | null>(null);
  const [place, setPlace] = useState<Place | null>(null);
  /** Both ends of the pull, in pixels of the player. */
  const [pull, setPull] = useState<{ id: number; x: number; y: number; toX: number; toY: number } | null>(null);
  const [nudge, setNudge] = useState(0);
  const [done, setDone] = useState(false);
  const frame = step.kind === 'pull' ? step.frame : null;

  useLayoutEffect(() => {
    const el = root.current;
    if (!el || !frame) return;
    const measure = () => setPlace(placeOf(el, picture, frame));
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

  const takeAll = () => {
    if (!place || done) return;
    setDone(true);
    onTake(null, place);
  };
  const keys = useRef({ takeAll, onCancel });
  keys.current = { takeAll, onCancel };
  useEffect(() => {
    // Nothing else gets the keys: neither the player nor the text in the notebook
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Tab' || event.key.startsWith('F')) return;
      if (event.key === 'Enter' && event.target instanceof HTMLButtonElement) return;
      event.stopPropagation();
      event.preventDefault();
      if (event.type !== 'keydown' || event.repeat) return;
      if (event.key === 'Escape') keys.current.onCancel();
      else if (event.key === 'Enter' || event.key.toLowerCase() === 's') keys.current.takeAll();
    };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('keyup', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('keyup', onKey, true);
    };
  }, []);

  /** The point of the finger, but never outside of the picture. */
  const pointOf = (event: React.PointerEvent) => {
    const box = root.current!.getBoundingClientRect();
    const { left, top, width, height } = place!;
    return {
      x: Math.max(left, Math.min(left + width, event.clientX - box.left)),
      y: Math.max(top, Math.min(top + height, event.clientY - box.top)),
    };
  };
  const box = pull && {
    left: Math.min(pull.x, pull.toX),
    top: Math.min(pull.y, pull.toY),
    width: Math.abs(pull.toX - pull.x),
    height: Math.abs(pull.toY - pull.y),
  };

  if (step.kind === 'ask')
    return (
      <div className="cut is-asking" data-testid="cut">
        <div className="cut-ask" role="dialog" aria-label="Show the picture">
          <h2>
            <Camera size={22} /> One click, then you can cut
          </h2>
          <p>This website hides its picture from other apps. Your browser can show it: allow this tab once. The picture stays on your computer.</p>
          <div>
            <button type="button" className="btn is-yellow" onClick={onAllow}>
              <Camera size={17} /> Show the picture
            </button>
            <button type="button" className="btn" onClick={onStandIn}>
              <Image size={17} /> Only its title picture
            </button>
            <button type="button" className="btn is-icon" onClick={onCancel} aria-label="Cancel">
              <X size={18} />
            </button>
          </div>
        </div>
      </div>
    );

  return (
    <div
      ref={root}
      className={`cut ${picture ? '' : 'is-large'} ${pull ? 'is-pulling' : ''} ${done ? 'is-done' : ''}`}
      data-testid="cut"
      onPointerDown={(event) => {
        if (event.button !== 0 || pull || done || !place || (event.target as Element).closest('button')) return;
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        const { x, y } = pointOf(event);
        setPull({ id: event.pointerId, x, y, toX: x, toY: y });
      }}
      onPointerMove={(event) => {
        if (!pull || done || event.pointerId !== pull.id) return;
        const { x, y } = pointOf(event);
        setPull({ ...pull, toX: x, toY: y });
      }}
      onPointerUp={(event) => {
        if (!pull || !box || done || event.pointerId !== pull.id) return;
        if (box.width < SMALLEST_PX || box.height < SMALLEST_PX) {
          setPull(null);
          setNudge((n) => n + 1);
          return;
        }
        setDone(true);
        const { left, top, width, height } = place!;
        onTake({ x: (box.left - left) / width, y: (box.top - top) / height, w: box.width / width, h: box.height / height }, place!);
      }}
      onPointerCancel={() => !done && setPull(null)}
      onContextMenu={(event) => event.preventDefault()}
    >
      {box && (
        <div className="cut-box" style={box}>
          {['nw', 'ne', 'sw', 'se'].map((corner) => (
            <i key={corner} className={`is-${corner}`} />
          ))}
        </div>
      )}
      {place && (
        <div key={nudge} className={`cut-hint ${nudge > 0 ? 'is-nudged' : ''}`}>
          <b>
            <Crop size={18} /> {phone ? 'Pull a box' : 'Pull a box over the part you want'}
          </b>
          <button type="button" className="btn is-small" onClick={takeAll} title="Whole board (Enter)">
            <Maximize size={15} /> Whole board
          </button>
          <button type="button" className="btn is-icon is-small" onClick={onCancel} aria-label="Cancel" title="Cancel (Esc)">
            <X size={17} />
          </button>
        </div>
      )}
    </div>
  );
};

export default CutBox;
