import React, { useCallback, useState } from 'react';
import { createPortal } from 'react-dom';
import { closedBox } from './speed/originals';

/** Styles of the page do not reach into the box. Mouse and fingers meet the box itself, never the video in it. */
export const IN_BOX: React.CSSProperties = { display: 'block', width: '100%', height: '100%', objectFit: 'contain', pointerEvents: 'none' };

/**
 * The <video> of a lecture sits in a closed box. Browser extensions that hold every video at "their" speed
 * cannot find it there, so the speed that the student chose is the speed that plays.
 */
export const VideoBox: React.FC<{ hidden: boolean; children: React.ReactNode }> = ({ hidden, children }) => {
  const [box] = useState(() => {
    const host = document.createElement('div');
    host.className = 'video-box';
    host.dataset.picture = '';
    return { host, inside: closedBox(host) };
  });
  const place = useCallback((el: HTMLDivElement | null) => el?.append(box.host), [box]);
  return (
    <div ref={place} className="video-place" style={hidden ? { display: 'none' } : undefined}>
      {createPortal(children, box.inside)}
    </div>
  );
};
