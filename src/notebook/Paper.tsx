import React, { memo, useId } from 'react';
import { WHITEBOARD_LOGICAL_H as PAGE_H, WHITEBOARD_LOGICAL_W as PAGE_W } from '../lib/whiteboardExport';
import { WhiteboardPaperStyle } from '../types/player';
import { FIRST_RULE, LAST_RULE, RULE_STEP } from './pages';

const RULES = Array.from({ length: (LAST_RULE - FIRST_RULE) / RULE_STEP + 1 }, (_, i) => `M28 ${FIRST_RULE + i * RULE_STEP}H${PAGE_W - 28}`).join('');

/** The paper itself. Same measures as in the PDF (`drawWhiteboardPaper`). */
export const Paper: React.FC<{ kind: WhiteboardPaperStyle }> = memo(({ kind }) => {
  const id = useId();
  if (kind === 'plain') return null;
  return (
    <svg className="paper" viewBox={`0 0 ${PAGE_W} ${PAGE_H}`} preserveAspectRatio="none" aria-hidden="true">
      {kind === 'lined' ? (
        <>
          <path d={RULES} stroke="rgba(148, 163, 184, 0.42)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
          <path d={`M76 0V${PAGE_H}`} stroke="rgba(239, 68, 68, 0.36)" strokeWidth="1.4" />
        </>
      ) : (
        <>
          <pattern id={id} x="16" y="16" width="32" height="32" patternUnits="userSpaceOnUse">
            <circle cx="16" cy="16" r="1.6" fill="rgba(100, 116, 139, 0.4)" />
          </pattern>
          <rect x="16" y="16" width={PAGE_W - 34} height={PAGE_H - 34} fill={`url(#${id})`} />
        </>
      )}
    </svg>
  );
});
