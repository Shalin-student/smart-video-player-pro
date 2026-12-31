import React from 'react';
import { hasMoment, pillOf } from '../draw/timePill';
import type { Moment } from '../lib/pauseCanvas';
import { WHITEBOARD_LOGICAL_H as PAGE_H, WHITEBOARD_LOGICAL_W as PAGE_W } from '../lib/whiteboardExport';
import { WhiteboardPage } from '../types/player';

interface TimePillsProps {
  page: WhiteboardPage;
  onJump: (moment: Moment) => void;
}

/**
 * The buttons on the times of the pictures. The pills themselves are drawn on the page, so they move along with their
 * picture and are in the PDF. These lie on them and catch the clicks.
 */
export const TimePills: React.FC<TimePillsProps> = ({ page, onJump }) => (
  <>
    {page.actions.filter(hasMoment).map((picture) => {
      const { x, y, w, h, label } = pillOf(picture);
      return (
        <button
          key={picture.id}
          type="button"
          className="time-pill"
          style={{ left: `${(x / PAGE_W) * 100}%`, top: `${(y / PAGE_H) * 100}%`, width: `${(w / PAGE_W) * 100}%`, height: `${(h / PAGE_H) * 100}%` }}
          aria-label={`Play the video from ${label}`}
          title={`Play the video from ${label}`}
          // The text that is being typed keeps the keyboard
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => onJump(picture.moment)}
        />
      );
    })}
  </>
);
