import React from 'react';
import { ShapeKind } from '../lib/pauseCanvas';

export const PaintShapeGlyph: React.FC<{ kind: ShapeKind; size?: number }> = ({ kind, size = 14 }) => {
  const s = {
    width: size,
    height: size,
    viewBox: '0 0 20 20',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.9,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  };

  switch (kind) {
    case 'line':
      return (
        <svg {...s}>
          <line x1="3" y1="17" x2="17" y2="3" />
        </svg>
      );
    case 'dashedLine':
      return (
        <svg {...s}>
          <line x1="2.5" y1="17.5" x2="17.5" y2="2.5" strokeDasharray="3.2 2.6" />
        </svg>
      );
    case 'arrow':
      return (
        <svg {...s}>
          <line x1="3" y1="17" x2="16.5" y2="3.5" />
          <polyline points="10.5,3.5 16.5,3.5 16.5,9.5" />
        </svg>
      );
    case 'doubleArrow':
      return (
        <svg {...s}>
          <line x1="3.5" y1="16.5" x2="16.5" y2="3.5" />
          <polyline points="11.5,3.5 16.5,3.5 16.5,8.5" />
          <polyline points="8.5,16.5 3.5,16.5 3.5,11.5" />
        </svg>
      );
    case 'curveArc':
      return (
        <svg {...s}>
          <path d="M2.5 15 Q10 2 17.5 15" />
        </svg>
      );
    case 'circle':
      return (
        <svg {...s}>
          <ellipse cx="10" cy="10" rx="7" ry="6.5" />
        </svg>
      );
    case 'rect':
      return (
        <svg {...s}>
          <rect x="3" y="4" width="14" height="12" />
        </svg>
      );
    case 'roundRect':
      return (
        <svg {...s}>
          <rect x="3" y="4" width="14" height="12" rx="3.5" />
        </svg>
      );
    case 'triangle':
      return (
        <svg {...s}>
          <polygon points="10,3 17.5,16.5 2.5,16.5" />
        </svg>
      );
    case 'rightTriangle':
      return (
        <svg {...s}>
          <polygon points="3,3.5 17,16.5 3,16.5" />
        </svg>
      );
    case 'diamond':
      return (
        <svg {...s}>
          <polygon points="10,2.5 17.5,10 10,17.5 2.5,10" />
        </svg>
      );
    case 'pentagon':
      return (
        <svg {...s}>
          <polygon points="10,2.5 17.5,8 14.6,17 5.4,17 2.5,8" />
        </svg>
      );
    case 'hexagon':
      return (
        <svg {...s}>
          <polygon points="10,2.5 16.8,6.3 16.8,13.7 10,17.5 3.2,13.7 3.2,6.3" />
        </svg>
      );
    case 'octagon':
      return (
        <svg {...s}>
          <polygon points="6.8,2.5 13.2,2.5 17.5,6.8 17.5,13.2 13.2,17.5 6.8,17.5 2.5,13.2 2.5,6.8" />
        </svg>
      );
    case 'parallelogram':
      return (
        <svg {...s}>
          <polygon points="6,4.5 17.5,4.5 14,15.5 2.5,15.5" />
        </svg>
      );
    case 'star':
      return (
        <svg {...s}>
          <polygon points="10,2.2 12.3,7.3 17.8,7.9 13.7,11.6 14.8,17.2 10,14.3 5.2,17.2 6.3,11.6 2.2,7.9 7.7,7.3" />
        </svg>
      );
    case 'cross':
      return (
        <svg {...s}>
          <polygon points="7.5,2.8 12.5,2.8 12.5,7.5 17.2,7.5 17.2,12.5 12.5,12.5 12.5,17.2 7.5,17.2 7.5,12.5 2.8,12.5 2.8,7.5 7.5,7.5" />
        </svg>
      );
    case 'axes':
      return (
        <svg {...s}>
          <polyline points="4.5,3 4.5,15.5 17,15.5" />
          <polyline points="2.5,5.5 4.5,3 6.5,5.5" />
          <polyline points="14.5,13.5 17,15.5 14.5,17.5" />
        </svg>
      );
    case 'bracket':
      return (
        <svg {...s}>
          <path d="M6.5 3 Q10.5 3 10.5 6.8 L10.5 8.5 Q10.5 10 14 10 Q10.5 10 10.5 11.5 L10.5 13.2 Q10.5 17 6.5 17" />
        </svg>
      );
    case 'callout':
      return (
        <svg {...s}>
          <path d="M3 4.5 H17 V13 H9.5 L5.5 16.8 L6.2 13 H3 Z" />
        </svg>
      );
    case 'arrowRight':
      return (
        <svg {...s}>
          <polygon points="2.5,7 11.5,7 11.5,3.8 17.5,10 11.5,16.2 11.5,13 2.5,13" />
        </svg>
      );
    case 'arrowLeft':
      return (
        <svg {...s}>
          <polygon points="17.5,7 8.5,7 8.5,3.8 2.5,10 8.5,16.2 8.5,13 17.5,13" />
        </svg>
      );
    case 'arrowUp':
      return (
        <svg {...s}>
          <polygon points="10,2.5 16.2,8.8 13,8.8 13,17.5 7,17.5 7,8.8 3.8,8.8" />
        </svg>
      );
    case 'arrowDown':
      return (
        <svg {...s}>
          <polygon points="7,2.5 13,2.5 13,11.2 16.2,11.2 10,17.5 3.8,11.2 7,11.2" />
        </svg>
      );
  }
};
