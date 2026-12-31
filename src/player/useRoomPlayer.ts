import { useEffect, useMemo, useRef } from 'react';
import type { PlayerPort } from '../together/playback';
import type { AnyRoom } from '../together/Room';
import { PlaybackClock } from './clock';
import { isApple } from './speed/apple';
import { SpeedController } from './speed/SpeedController';
import type { Playback } from './usePlayback';

interface RoomPlayerOptions {
  room: AnyRoom | null;
  /** The lecture has a file or an address, so there is something to control. */
  isConnected: boolean;
  isYouTube: boolean;
  isMuted: boolean;
  speed: SpeedController;
  clock: PlaybackClock;
  beforePlay: () => void;
  pickSpeed: (rate: number) => void;
  hold: (on: boolean) => void;
}

/**
 * Puts the room between the buttons and the player: while friends watch together, Play, Pause and a jump are for everybody. Without a
 * room, nothing changes.
 */
export function useRoomPlayer(own: Playback, options: RoomPlayerOptions): Playback {
  const { room, isConnected, speed, clock } = options;
  const latest = useRef({ own, options });
  latest.current = { own, options };
  const shared = room?.playback ?? null;
  const { isReady, isPlaying, getTime, play, pause, seek } = own;

  const port = useMemo<PlayerPort>(
    () => ({
      isReady,
      isPlaying,
      isAtEnd: () => clock.duration > 0 && getTime() > clock.duration - 0.4,
      getTime,
      play: () => {
        latest.current.options.beforePlay();
        play();
      },
      pause,
      seek,
      reins: () => (latest.current.options.isYouTube ? 'rough' : isApple ? 'jumps' : 'fine'),
      isMuted: () => latest.current.options.isMuted,
      getSpeed: () => speed.own(),
      setRoomSpeed: (rate) => speed.setRoom(rate),
      pickSpeed: (rate) => latest.current.options.pickSpeed(rate),
      hold: (on) => latest.current.options.hold(on),
    }),
    [isReady, isPlaying, getTime, play, pause, seek, speed, clock]
  );
  useEffect(() => {
    if (!shared || !isConnected) return;
    shared.attach(port);
    return () => shared.detach(port);
  }, [shared, port, isConnected]);
  // At once, and not only at the next look
  const { playing } = own;
  useEffect(() => shared?.touch(), [shared, playing]);

  if (!shared) return own;
  return {
    ...own,
    play: shared.play,
    pause: shared.pause,
    seek: shared.seek,
    toggle: () => (isPlaying() ? shared.pause() : shared.play()),
    begin: (at, andPlay) => {
      // The lecture is still loading: it begins as always, and the room takes over afterwards
      if (!isReady()) own.begin(at, andPlay);
      else {
        if (at !== null) shared.seek(at);
        if (andPlay) shared.play();
      }
    },
  };
}
