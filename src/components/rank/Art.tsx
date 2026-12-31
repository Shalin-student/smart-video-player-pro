import React, { memo } from 'react';
import type { Drawing } from '../../game/art';

/** Shows a drawing. Without a `label` it is only decoration. */
export const Art: React.FC<{ drawing: Drawing; label?: string; className?: string }> = memo(({ drawing, label, className }) => (
  <svg
    className={className}
    viewBox={`0 0 ${drawing.width} ${drawing.height}`}
    role={label ? 'img' : undefined}
    aria-label={label}
    aria-hidden={label ? undefined : true}
    strokeLinejoin="round"
    strokeLinecap="round"
  >
    {drawing.shapes.map(({ d, fill, line, width }, i) => (
      <path key={i} d={d} fill={fill ?? 'none'} stroke={line} strokeWidth={width} />
    ))}
  </svg>
));
