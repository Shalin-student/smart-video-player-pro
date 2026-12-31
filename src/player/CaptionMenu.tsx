import React from 'react';
import { Captions, FolderOpen, Upload } from 'lucide-react';
import { SwitchRow } from '../components/SwitchRow';
import { PlayerSettings, SubtitleTrack } from '../types/player';

const SIZES = [
  ['S', 15],
  ['M', 19],
  ['L', 23],
  ['XL', 27],
  ['XXL', 32],
] as const;

interface CaptionMenuProps {
  on: boolean;
  tracks: SubtitleTrack[];
  activeTrackId: string | undefined;
  style: PlayerSettings['subtitleStyle'];
  onToggle: () => void;
  onStyle: (patch: Partial<PlayerSettings['subtitleStyle']>) => void;
  onPickTrack: (id: string) => void;
  onLoadFile: () => void;
  onLoadFolder: () => void;
  onLoadMany: () => void;
}

export const CaptionMenu: React.FC<CaptionMenuProps> = ({
  on,
  tracks,
  activeTrackId,
  style,
  onToggle,
  onStyle,
  onPickTrack,
  onLoadFile,
  onLoadFolder,
  onLoadMany,
}) => {
  const shift = (by: number) => onStyle({ timeOffset: Math.max(-10, Math.min(10, Math.round((style.timeOffset + by) * 10) / 10)) });
  return (
    <>
      <SwitchRow label={<strong>Captions</strong>} on={on} onChange={onToggle} />
      <div className="popover-row">
        <span>Text size</span>
        <div className="segment">
          {SIZES.map(([label, px]) => (
            <button key={label} type="button" aria-pressed={style.fontSize === px} onClick={() => onStyle({ fontSize: px })}>
              {label}
            </button>
          ))}
        </div>
      </div>
      {tracks.length > 0 && (
        <>
          <div className="popover-row">
            <span>
              Timing <span className="num">{`${style.timeOffset > 0 ? '+' : ''}${style.timeOffset}s`}</span>
            </span>
            <div className="segment">
              <button type="button" onClick={() => shift(-0.5)}>
                −0.5
              </button>
              <button type="button" onClick={() => onStyle({ timeOffset: 0 })}>
                Reset
              </button>
              <button type="button" onClick={() => shift(0.5)}>
                +0.5
              </button>
            </div>
          </div>
          <div className="caption-tracks" role="radiogroup" aria-label="Caption language">
            {tracks.map((track) => (
              <button key={track.id} type="button" role="radio" aria-checked={track.id === activeTrackId} onClick={() => onPickTrack(track.id)}>
                <span className="is-cut">{track.label}</span>
                {track.lang && <span className="num">{track.lang.toUpperCase()}</span>}
              </button>
            ))}
          </div>
        </>
      )}
      <div className="popover-actions">
        <button type="button" className="btn is-small is-yellow" onClick={onLoadFile}>
          <Upload size={14} /> File for this lecture
        </button>
        <button type="button" className="btn is-small" data-testid="cc-bulk-folder-btn" onClick={onLoadFolder}>
          <FolderOpen size={14} /> Folder for all lectures
        </button>
        <button type="button" className="btn is-small" data-testid="cc-bulk-files-btn" onClick={onLoadMany}>
          <Captions size={14} /> Several files
        </button>
      </div>
    </>
  );
};
