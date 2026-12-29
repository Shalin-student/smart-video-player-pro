import React from 'react';
import { BrushStyle, MS_PAINT_BRUSHES } from '../lib/pauseCanvas';

interface BrushGalleryMenuProps {
  activeBrush: BrushStyle;
  color: string;
  onSelectBrush: (brush: BrushStyle) => void;
}

/** Windows 11 MS-Paint authentic 9-Brush gallery dropdown with wavy stroke previews (Image 5). */
export const BrushGalleryMenu: React.FC<BrushGalleryMenuProps> = ({
  activeBrush,
  color,
  onSelectBrush,
}) => {
  const strokePreviewColor = color === '#ffffff' || color === '#fff8dc' ? '#1e293b' : color;

  const renderWave = (id: BrushStyle) => {
    switch (id) {
      case 'calligraphyBrush':
        return (
          <svg width="56" height="16" viewBox="0 0 56 16" fill="none">
            <path
              d="M3 11 C 14 2, 24 14, 36 8 C 44 4, 49 9, 53 7"
              stroke={strokePreviewColor}
              strokeWidth="4.2"
              strokeLinecap="butt"
              opacity="0.92"
            />
          </svg>
        );
      case 'calligraphyPen':
        return (
          <svg width="56" height="16" viewBox="0 0 56 16" fill="none">
            <path
              d="M3 10 C 15 3, 25 14, 38 7 C 45 4, 49 8, 53 6"
              stroke={strokePreviewColor}
              strokeWidth="2.8"
              strokeLinecap="square"
            />
          </svg>
        );
      case 'airbrush':
        return (
          <svg width="56" height="16" viewBox="0 0 56 16" fill="none">
            <path
              d="M4 9 C 16 4, 28 13, 52 7"
              stroke={strokePreviewColor}
              strokeWidth="6"
              strokeLinecap="round"
              strokeDasharray="1 3.5"
              opacity="0.52"
            />
            <path
              d="M6 10 C 18 5, 29 12, 50 8"
              stroke={strokePreviewColor}
              strokeWidth="3.2"
              strokeLinecap="round"
              strokeDasharray="1.2 2.4"
              opacity="0.72"
            />
          </svg>
        );
      case 'oilBrush':
        return (
          <svg width="56" height="16" viewBox="0 0 56 16" fill="none">
            <path d="M3 9 C 15 3, 28 14, 53 7" stroke={strokePreviewColor} strokeWidth="5.4" strokeLinecap="round" opacity="0.88" />
            <path d="M4 7.5 C 16 2, 28 12.5, 52 6" stroke="#ffffff" strokeWidth="0.9" opacity="0.45" />
            <path d="M4 10.5 C 16 5, 28 15, 52 8.5" stroke="#000000" strokeWidth="0.9" opacity="0.22" />
          </svg>
        );
      case 'crayon':
        return (
          <svg width="56" height="16" viewBox="0 0 56 16" fill="none">
            <path
              d="M3 9 C 15 3, 28 14, 53 7"
              stroke={strokePreviewColor}
              strokeWidth="5"
              strokeLinecap="round"
              strokeDasharray="2.2 1.4 0.9 1.2"
              opacity="0.85"
            />
          </svg>
        );
      case 'marker':
        return (
          <svg width="56" height="16" viewBox="0 0 56 16" fill="none">
            <path
              d="M4 9 C 16 4, 28 13, 52 7"
              stroke={strokePreviewColor}
              strokeWidth="6.2"
              strokeLinecap="butt"
              opacity="0.55"
            />
          </svg>
        );
      case 'naturalPencil':
        return (
          <svg width="56" height="16" viewBox="0 0 56 16" fill="none">
            <path
              d="M3 9.5 C 16 4, 28 13, 53 7"
              stroke={strokePreviewColor}
              strokeWidth="2.1"
              strokeLinecap="round"
              strokeDasharray="3 0.9 1.4 0.7"
              opacity="0.72"
            />
          </svg>
        );
      case 'watercolor':
        return (
          <svg width="56" height="16" viewBox="0 0 56 16" fill="none">
            <path d="M4 9 C 16 4, 28 13, 52 7" stroke={strokePreviewColor} strokeWidth="7.5" strokeLinecap="round" opacity="0.24" />
            <path d="M4 9 C 16 4, 28 13, 52 7" stroke={strokePreviewColor} strokeWidth="4.2" strokeLinecap="round" opacity="0.34" />
          </svg>
        );
      default:
        return (
          <svg width="56" height="16" viewBox="0 0 56 16" fill="none">
            <path
              d="M3 9 C 15 3, 28 14, 53 7"
              stroke={strokePreviewColor}
              strokeWidth="4.4"
              strokeLinecap="round"
            />
          </svg>
        );
    }
  };

  return (
    <div className="mspaint-brush-menu" role="menu" aria-label="Brush Styles" data-testid="mspaint-brush-menu">
      {MS_PAINT_BRUSHES.map((b) => {
        const isActive =
          activeBrush === b.id ||
          (b.id === 'brush' && activeBrush === 'pen') ||
          (b.id === 'marker' && activeBrush === 'highlighter') ||
          (b.id === 'calligraphyBrush' && activeBrush === 'calligraphy');
        return (
          <button
            key={b.id}
            type="button"
            role="menuitemradio"
            aria-checked={isActive}
            className={`mspaint-brush-row ${isActive ? 'active' : ''}`}
            onClick={() => onSelectBrush(b.id)}
          >
            <span className="mspaint-brush-label">{b.label}</span>
            <span className="mspaint-brush-wave">{renderWave(b.id)}</span>
          </button>
        );
      })}
    </div>
  );
};

interface PaintVerticalSlidersProps {
  size: number;
  opacity: number;
  onChangeSize: (px: number) => void;
  onChangeOpacity: (pct: number) => void;
  visible?: boolean;
}

/** Windows 11 MS-Paint style floating Left-Edge Vertical Size & Opacity sliders (Image 5). */
export const PaintVerticalSliders: React.FC<PaintVerticalSlidersProps> = ({
  size,
  opacity,
  onChangeSize,
  onChangeOpacity,
  visible = true,
}) => {
  if (!visible) return null;
  const clampedOpacity = Math.max(10, Math.min(100, Math.round(opacity)));
  const clampedSize = Math.max(1, Math.min(32, Math.round(size)));

  return (
    <div
      className="mspaint-left-sliders"
      data-testid="mspaint-left-sliders"
      onPointerDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      {/* Size Vertical Pill */}
      <div className="mspaint-vslider-pill" title={`Stroke Size: ${clampedSize}px`}>
        <span className="mspaint-vslider-ico" aria-hidden="true">
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor">
            <path d="M2 4 Q 8 2 14 4" strokeWidth="1.2" strokeLinecap="round" />
            <path d="M2 8 Q 8 6 14 8" strokeWidth="2.1" strokeLinecap="round" />
            <path d="M2 12.5 Q 8 10.5 14 12.5" strokeWidth="3.2" strokeLinecap="round" />
          </svg>
        </span>
        <div className="mspaint-vslider-track-wrap">
          <input
            type="range"
            className="mspaint-vslider-input"
            aria-label="Stroke Size"
            min={1}
            max={32}
            step={1}
            value={clampedSize}
            onChange={(e) => onChangeSize(Number(e.target.value))}
          />
        </div>
        <span className="mspaint-vslider-val">{clampedSize}</span>
      </div>

      {/* Opacity Vertical Pill */}
      <div className="mspaint-vslider-pill" title={`Opacity: ${clampedOpacity}%`}>
        <span className="mspaint-vslider-ico" aria-hidden="true">
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
            <path d="M8 2 C8 2 3.5 7.2 3.5 10.2 A4.5 4.5 0 0 0 12.5 10.2 C12.5 7.2 8 2 8 2 Z" />
            <path d="M8 2 C8 2 12.5 7.2 12.5 10.2 A4.5 4.5 0 0 1 8 14.7 Z" fill="currentColor" opacity="0.55" />
          </svg>
        </span>
        <div className="mspaint-vslider-track-wrap">
          <input
            type="range"
            className="mspaint-vslider-input"
            aria-label="Brush Opacity"
            min={10}
            max={100}
            step={5}
            value={clampedOpacity}
            onChange={(e) => onChangeOpacity(Number(e.target.value))}
          />
        </div>
        <span className="mspaint-vslider-val">{clampedOpacity}%</span>
      </div>
    </div>
  );
};
