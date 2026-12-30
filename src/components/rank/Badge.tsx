import React, { memo } from 'react';
import { badgeOf } from '../../game/badges';
import { Rank, STEPS } from '../../game/ranks';
import '../../styles/badge.css';

/** The badge of a rank. Without `isNamed` it is only decoration, because its name stands next to it. */
export const Badge: React.FC<{ rank: Rank; className?: string; isNamed?: boolean; isLocked?: boolean; isSmall?: boolean }> = memo(
  ({ rank, className = '', isNamed, isLocked, isSmall }) => (
    <img
      className={`badge ${isLocked ? 'is-locked' : ''} ${className}`}
      src={badgeOf(rank.id, isSmall)}
      alt={isNamed ? `${rank.name}: ${rank.about}` : ''}
      width={400}
      height={400}
      decoding="async"
      draggable={false}
    />
  )
);

/** The small steps inside a rank: one diamond for each. */
export const Steps: React.FC<{ step: number }> = ({ step }) => (
  <span className="rank-steps" role="img" aria-label={`Step ${step} of ${STEPS}`}>
    {Array.from({ length: STEPS }, (_, i) => (
      <i key={i} className={i < step ? 'is-done' : ''} />
    ))}
  </span>
);
