import React from 'react';
import { SubtitleStyle } from '../types/player';

interface CaptionOverlayProps {
  /** Active caption text from loaded .SRT / .VTT or embedded track */
  text: string | null;
  /** True when user turned CC on and no subtitle track is loaded yet */
  emptyHint?: boolean;
  styleConfig: SubtitleStyle;
  onImportSubtitleClick?: () => void;
  isYouTube?: boolean;
  controlsVisible?: boolean;
}

/**
 * Clean, distraction-free Closed Captions (CC) display for .SRT / .VTT subtitles.
 * Pure display (non-clickable text) so studying stays effortless without accidental popups.
 */
export const CaptionOverlay: React.FC<CaptionOverlayProps> = ({
  text,
  emptyHint,
  styleConfig,
  onImportSubtitleClick,
  isYouTube = false,
  controlsVisible = false,
}) => {
  const cleanText = text?.trim() ?? '';

  if (!cleanText) {
    if (!emptyHint) return null;
    return (
      <div
        className={`cc-stage-wrap ${controlsVisible ? 'controls-up' : 'controls-down'}`}
        onClick={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <div className="cc-empty-hint-pill">
          <span>
            {isYouTube
              ? 'CC ON — Load a .SRT / .VTT subtitle file from the CC menu.'
              : 'CC ON — Load a .SRT / .VTT file or Subtitle Folder to view captions.'}
          </span>
          {onImportSubtitleClick && (
            <button type="button" className="cc-hint-btn" onClick={onImportSubtitleClick}>
              Load .SRT/.VTT
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      className={`cc-stage-wrap ${controlsVisible ? 'controls-up' : 'controls-down'}`}
      style={{ pointerEvents: 'none' }}
    >
      <div
        className="cc-caption-pill cc-simple-caption"
        style={{
          fontSize: `${styleConfig.fontSize}px`,
          color: styleConfig.color,
          background: `rgba(8, 10, 16, ${Math.max(0.55, styleConfig.bgOpacity)})`,
          pointerEvents: 'none',
          userSelect: 'none',
        }}
        role="region"
        aria-live="polite"
        aria-label="Closed Captions"
      >
        {cleanText.split('\n').map((line, lineIdx) => (
          <div key={lineIdx} className="cc-line">
            {line}
          </div>
        ))}
      </div>
    </div>
  );
};
