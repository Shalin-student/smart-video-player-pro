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
  const button = useRef<HTMLButtonElement | null>(null);
  const timeOver = useRef(onTimeOver);
  timeOver.current = onTimeOver;

  useEffect(() => {
    if (item.byKeyboard) button.current?.focus();
  }, [item]);

  // The time stops while the mouse is on the message or the button has the focus
  useEffect(() => {
    if (held) return;
    const timer = window.setTimeout(() => timeOver.current(), UNDO_MS);
    return () => window.clearTimeout(timer);
  }, [item, held]);

  return (
    <div
      className="toast-item"
      onMouseEnter={() => setHeld(true)}
      onMouseLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
    >
      <span className="is-cut">
        Removed: {item.video.title}
        {more > 0 && ` (+${more})`}
      </span>
      <button
        ref={button}
        type="button"
        className="btn is-small is-yellow"
        onClick={(event) => {
          // After a mouse click, the space bar must control the video again
          if (event.detail > 0) event.currentTarget.blur();
          onUndo();
        }}
      >
        Undo
      </button>
    </div>
  );
};
