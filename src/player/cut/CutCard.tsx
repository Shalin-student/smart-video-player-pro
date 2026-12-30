import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { BookOpen, ImageDown, Play, Undo2 } from 'lucide-react';
import '../../styles/cut.css';
import { formatTime } from '../../utils/format';
import type { CutCardData } from './useCut';

const SHOWN_MS = 6000;

interface CutCardProps {
  card: CutCardData;
  phone: boolean;
  onOpen: () => void;
  onSave: () => void;
  onUndo: () => void;
  onClose: () => void;
}

/** Says for a few seconds that the part is in the notebook. The video plays on. */
export const CutCard: React.FC<CutCardProps> = ({ card, phone, onOpen, onSave, onUndo, onClose }) => {
  const box = useRef<HTMLDivElement | null>(null);
  const picture = useRef<HTMLButtonElement | null>(null);
  const flying = useRef<HTMLImageElement | null>(null);
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (held) return;
    const timer = window.setTimeout(onClose, SHOWN_MS);
    return () => window.clearTimeout(timer);
  }, [held, card, onClose]);
  // On a phone the card covers a good part of the picture: a tap next to it takes it away
  useEffect(() => {
    if (!phone) return;
    const onDown = (event: PointerEvent) => !box.current?.contains(event.target as Node) && onClose();
    window.addEventListener('pointerdown', onDown, true);
    return () => window.removeEventListener('pointerdown', onDown, true);
  }, [phone, onClose]);

  // The part flies from its place in the video into the card
  const { from } = card;
  useLayoutEffect(() => {
    const el = flying.current;
    const to = picture.current;
    if (!el || !from || !to || !box.current) return;
    const scale = Math.min(to.offsetWidth / from.width, to.offsetHeight / from.height);
    const x = box.current.offsetLeft + to.offsetLeft + (to.offsetWidth - from.width * scale) / 2 - from.left;
    const y = box.current.offsetTop + to.offsetTop + (to.offsetHeight - from.height * scale) / 2 - from.top;
    const flight = el.animate(
      [
        { transform: 'none' },
        { transform: 'scale(1.04)', offset: 0.18, easing: 'cubic-bezier(0.5, 0, 0.2, 1)' },
        { transform: `translate(${x}px, ${y}px) scale(${scale})`, opacity: 1, offset: 0.92 },
        { transform: `translate(${x}px, ${y}px) scale(${scale})`, opacity: 0 },
      ],
      { duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 720, fill: 'forwards' }
    );
    return () => flight.cancel();
  }, [from]);

  return (
    <>
      {from && <img ref={flying} className="cut-flying" style={from} src={card.picture.dataUrl} alt="" />}
      <div
        ref={box}
        className={`cut-card ${phone ? 'is-phone' : ''} ${from ? 'is-late' : ''}`}
        data-testid="cut-card"
        role="status"
        // It never goes away under the mouse or the finger
        onPointerEnter={() => setHeld(true)}
        onPointerLeave={() => setHeld(false)}
      >
        <button ref={picture} type="button" className="cut-card-picture" onClick={onOpen} aria-label="Open this page">
          <img src={card.picture.dataUrl} alt="" />
          <span className="num">
            <Play size={10} fill="currentColor" /> {formatTime(card.time)}
          </span>
        </button>
        <div className="cut-card-main">
          <b>In your notebook, page {card.page}</b>
          {card.isStandIn && <small>This website hides its picture from apps, so this is its title picture. The time still leads back here.</small>}
          <div className="cut-card-actions">
            <button type="button" className="btn is-small is-yellow" onClick={onOpen}>
              <BookOpen size={15} /> Open
            </button>
            <button type="button" className="btn is-small" onClick={onSave} aria-label="Save as a file">
              <ImageDown size={15} /> <span>Save as a file</span>
            </button>
            <button type="button" className="btn is-small" onClick={onUndo} aria-label="Undo">
              <Undo2 size={15} /> <span>Undo</span>
            </button>
          </div>
        </div>
      </div>
    </>
  );
};
