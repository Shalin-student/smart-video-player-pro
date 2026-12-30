import React, { useEffect, useRef, useState } from 'react';
import { BookOpen, Camera, Crop, ImageDown, Maximize, Play, Undo2 } from 'lucide-react';
import '../../styles/board.css';
import { formatTime } from '../../utils/format';
import type { BoardCardData } from './useBoard';

const SHOWN_MS = 7000;
const SHOWN_ON_PHONE_MS = 5000;

interface BoardCardProps {
  card: BoardCardData;
  phone: boolean;
  onOpen: () => void;
  onSwap: () => void;
  onReal: () => void;
  onSave: () => void;
  onUndo: () => void;
  onClose: () => void;
}

/** Shows for a few seconds which part of the picture went into the notebook. The video plays on. */
export const BoardCard: React.FC<BoardCardProps> = ({ card, phone, onOpen, onSwap, onReal, onSave, onUndo, onClose }) => {
  const box = useRef<HTMLDivElement | null>(null);
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (held) return;
    const timer = window.setTimeout(onClose, phone ? SHOWN_ON_PHONE_MS : SHOWN_MS);
    return () => window.clearTimeout(timer);
  }, [held, card, phone, onClose]);
  // On a phone the card covers a good part of the picture: a tap next to it takes it away
  useEffect(() => {
    if (!phone) return;
    const onDown = (event: PointerEvent) => !box.current?.contains(event.target as Node) && onClose();
    window.addEventListener('pointerdown', onDown, true);
    return () => window.removeEventListener('pointerdown', onDown, true);
  }, [phone, onClose]);
  return (
    <>
      {card.from && (
        <div className="board-cut" aria-hidden="true">
          <i style={card.from} />
        </div>
      )}
      <div
        ref={box}
        className={`board-card ${phone ? 'is-phone' : ''}`}
        data-testid="board-card"
        role="status"
        onPointerEnter={(event) => event.pointerType === 'mouse' && setHeld(true)}
        onPointerLeave={() => setHeld(false)}
      >
        <button type="button" className="board-card-picture" onClick={onOpen} aria-label="Open this page">
          <img src={card.picture.dataUrl} alt="" />
          <span className="num">
            <Play size={10} fill="currentColor" /> {formatTime(card.time)}
          </span>
        </button>
        <div className="board-card-main">
          <b>In your notebook, page {card.page}</b>
          {card.isStandIn && (
            <small>
              {card.canShare
                ? 'This website hides its picture from apps, so this is its title picture. Allow this tab once, and you get the real board.'
                : 'This website hides its picture from apps, so this is its title picture. The time still leads back here.'}
            </small>
          )}
          <div className="board-card-actions">
            <button type="button" className="btn is-small is-yellow" onClick={onOpen}>
              <BookOpen size={15} /> Open
            </button>
            {card.canShare && (
              <button type="button" className="btn is-small is-mint" onClick={onReal} aria-label="Take the real board">
                <Camera size={15} /> <span>Take the real board</span>
              </button>
            )}
            {card.canSwap && (
              <button type="button" className="btn is-small" onClick={onSwap} aria-label={card.isWhole ? 'Only the board' : 'Whole picture'}>
                {card.isWhole ? <Crop size={15} /> : <Maximize size={15} />} <span>{card.isWhole ? 'Only the board' : 'Whole picture'}</span>
              </button>
            )}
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
