import React, { useEffect, useRef, useState } from 'react';
import { RemovedLecture, UNDO_MS } from '../lib/removedLectures';

export interface UndoItem extends RemovedLecture {
  byKeyboard: boolean;
}

interface UndoBarProps {
  item: UndoItem;
  /** Other removed lectures that can also come back */
  more: number;
  onUndo: () => void;
  onTimeOver: () => void;
}

export const UndoBar: React.FC<UndoBarProps> = ({ item, more, onUndo, onTimeOver }) => {
  const [held, setHeld] = useState(false);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const onTimeOverRef = useRef(onTimeOver);
  onTimeOverRef.current = onTimeOver;

  useEffect(() => {
    if (item.byKeyboard) buttonRef.current?.focus();
  }, [item]);

  // The time stops while the mouse is on the message or the button has the focus
  useEffect(() => {
    if (held) return;
    const id = window.setTimeout(() => onTimeOverRef.current(), UNDO_MS);
    return () => window.clearTimeout(id);
  }, [item, held]);

  return (
    <div
      className="toast-item s5-undo-bar"
      onMouseEnter={() => setHeld(true)}
      onMouseLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
    >
      <span className="s5-undo-text" title={item.video.title}>
        Removed: {item.video.title}
      </span>
      {more > 0 && <span className="s5-undo-more">+{more} more</span>}
      <button
        ref={buttonRef}
        type="button"
        className="s5-undo-btn"
        onClick={(e) => {
          // After a mouse click, the space bar must control the video again
          if (e.detail > 0) e.currentTarget.blur();
          onUndo();
        }}
      >
        Undo
      </button>
    </div>
  );
};
