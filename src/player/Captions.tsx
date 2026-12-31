import React, { memo, useEffect, useState } from 'react';
import { SubtitleStyle, SubtitleTrack } from '../types/player';
import { findActiveCue } from '../utils/subtitles';
import { PlaybackClock, useClock } from './clock';

interface CaptionsProps {
  clock: PlaybackClock;
  video: React.RefObject<HTMLVideoElement | null>;
  track: SubtitleTrack | null;
  style: SubtitleStyle;
  /**
   * Above the buttons while they are visible, higher with the bar for repeating a part, and behind the round buttons of a phone.
   * At the top while the menu for captions is open: it shows every change there.
   */
  place: 'low' | 'raised' | 'high' | 'behind' | 'top';
  onLoadFile: () => void;
}

/** Captions inside the video file itself. Only some browsers (Safari) can read them. */
function useBuiltInCaption(video: React.RefObject<HTMLVideoElement | null>, on: boolean): string | null {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    setText(null);
    const tracks = video.current?.textTracks;
    if (!on || !tracks) return;
    let track: TextTrack | null = null;
    const show = () => {
      const cues = Array.from(track?.activeCues ?? []) as VTTCue[];
      setText(
        cues
          .map((cue) => cue.text)
          .filter(Boolean)
          .join('\n') || null
      );
    };
    const connect = () => {
      const first = tracks[0] ?? null;
      if (first === track) return;
      track?.removeEventListener('cuechange', show);
      track = first;
      if (!track) return;
      track.mode = 'hidden';
      track.addEventListener('cuechange', show);
    };
    connect();
    tracks.addEventListener('addtrack', connect);
    return () => {
      tracks.removeEventListener('addtrack', connect);
      track?.removeEventListener('cuechange', show);
    };
  }, [video, on]);
  return text;
}

/** Renders again only when the text changes, not on every tick of the clock. */
export const Captions: React.FC<CaptionsProps> = memo(({ clock, video, track, style, place, onLoadFile }) => {
  const cueText = useClock(clock, (c) => (track ? (findActiveCue(track.cues, c.time, style.timeOffset)?.text ?? null) : null));
  const builtIn = useBuiltInCaption(video, track === null);
  const text = (cueText ?? builtIn)?.trim();
  if (!text && (track || builtIn)) return null;
  return (
    <div className={`captions is-${place}`}>
      {text ? (
        <div
          className="captions-text"
          aria-live="off"
          style={{
            fontSize: `clamp(13px, ${style.fontSize / 9.6}cqw, ${style.fontSize}px)`,
            color: style.color,
            background: `rgba(8, 10, 16, ${Math.max(0.55, style.bgOpacity)})`,
          }}
        >
          {text}
        </div>
      ) : (
        <button type="button" className="btn is-small is-yellow" onClick={onLoadFile}>
          Load a caption file (.srt / .vtt)
        </button>
      )}
    </div>
  );
});
