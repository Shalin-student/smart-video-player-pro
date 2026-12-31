import { RefObject, useEffect, useRef, useState } from 'react';
import { loadYouTubeIframeApi, YTPlayerInstance } from '../lib/youtubeBridge';
import { VideoItem } from '../types/player';
import { Media, youTubeMedia } from './media';
import { SpeedController } from './speed/SpeedController';
import { connectYouTube } from './speed/targets';

interface Events {
  onReady: (media: Media, title?: string) => void;
  onGone: (media: Media) => void;
  onTime: (time: number, duration: number, buffered: number) => void;
  onPlaying: (playing: boolean) => void;
  onEnded: () => void;
  onError: (message: string) => void;
}

/** Shows a YouTube video inside `host` and reports what happens in it. */
export function useYouTubePlayer(
  video: VideoItem | null,
  host: RefObject<HTMLDivElement | null>,
  speed: SpeedController,
  events: Events
): { player: RefObject<YTPlayerInstance | null>; apiMissing: boolean } {
  const player = useRef<YTPlayerInstance | null>(null);
  const latest = useRef(events);
  latest.current = events;
  const [apiMissing, setApiMissing] = useState(false);
  const youtubeId = video?.sourceType === 'youtube' ? video.youtubeId : undefined;
  const startAt = useRef(0);
  startAt.current = video?.lastPosition ?? 0;

  useEffect(() => {
    setApiMissing(false);
    if (!youtubeId) return;
    let gone = false;
    let poll = 0;
    let disconnect: (() => void) | null = null;
    let media: Media | null = null;

    void loadYouTubeIframeApi().then((YT) => {
      if (gone) return;
      if (!YT || !host.current) {
        setApiMissing(true);
        return;
      }
      const mount = document.createElement('div');
      host.current.replaceChildren(mount);
      player.current = new YT.Player(mount, {
        width: '100%',
        height: '100%',
        videoId: youtubeId,
        playerVars: {
          controls: 0,
          rel: 0,
          modestbranding: 1,
          disablekb: 1,
          fs: 0,
          iv_load_policy: 3,
          playsinline: 1,
          enablejsapi: 1,
          cc_load_policy: 0,
          origin: window.location.origin,
          start: startAt.current > 2 ? Math.floor(startAt.current) : 0,
        },
        events: {
          onReady: ({ target }) => {
            if (gone) return;
            player.current = target;
            const own = youTubeMedia(target);
            media = own;
            disconnect = connectYouTube(speed, target);
            latest.current.onReady(own, target.getVideoData?.()?.title?.trim());
            poll = window.setInterval(() => {
              const duration = own.getDuration();
              latest.current.onTime(own.getTime(), duration, duration * (target.getVideoLoadedFraction?.() ?? 0));
              if (own.isPlaying()) speed.check();
            }, 250);
          },
          onPlaybackRateChange: () => speed.check(),
          onStateChange: ({ data }) => {
            if (gone) return;
            const { PLAYING, PAUSED, BUFFERING, ENDED } = YT.PlayerState;
            // YouTube forgets the speed while a video is only cued
            if (data === PLAYING || data === BUFFERING) speed.check();
            if (data === PLAYING) latest.current.onPlaying(true);
            if (data === PAUSED) latest.current.onPlaying(false);
            if (data === ENDED) latest.current.onEnded();
          },
          onError: ({ data }) => {
            if (data === 101 || data === 150) latest.current.onError('The owner of this video does not allow it to play in other apps.');
            else if (data === 100) latest.current.onError('This YouTube video was removed or is private.');
          },
        },
      });
    });

    return () => {
      gone = true;
      window.clearInterval(poll);
      disconnect?.();
      try {
        player.current?.destroy();
      } catch {
        // already gone
      }
      player.current = null;
      if (media) latest.current.onGone(media);
    };
  }, [youtubeId, video?.id, host, speed]);

  return { player, apiMissing };
}
