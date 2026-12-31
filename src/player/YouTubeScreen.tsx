import React, { useLayoutEffect, useRef } from 'react';

/** In real pixels: 4K. A phone cannot show more than the smaller one, and would only get warm. */
const LARGE = 3840;
const LARGE_ON_PHONES = 2560;

interface YouTubeScreenProps {
  /** Off: YouTube gives what fits the size on the page, which needs less data. */
  isBest: boolean;
  isPhone: boolean;
  children: React.ReactNode;
}

/**
 * YouTube chooses the quality of a video by the size of its player and by the speed of the internet. No website can ask for more
 * (`setPlaybackQuality` has no effect since 2019). So the player is always as large as a 4K screen, and is only shown smaller.
 * It also keeps its size when the student goes to fullscreen and back, so the video does not load again.
 */
export const YouTubeScreen: React.FC<YouTubeScreenProps> = ({ isBest, isPhone, children }) => {
  const screen = useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    const el = screen.current!;
    if (!isBest) {
      el.removeAttribute('style');
      return;
    }
    const place = el.parentElement!;
    const fit = () => {
      const { clientWidth, clientHeight } = place;
      if (clientWidth === 0 || clientHeight === 0) return;
      const shown = Math.min(clientWidth, (clientHeight * 16) / 9);
      const width = Math.round(Math.max(shown, (isPhone ? LARGE_ON_PHONES : LARGE) / window.devicePixelRatio));
      const height = Math.round((width * 9) / 16);
      const scale = shown / width;
      Object.assign(el.style, {
        inset: 'auto',
        left: `${(clientWidth - shown) / 2}px`,
        top: `${(clientHeight - height * scale) / 2}px`,
        width: `${width}px`,
        height: `${height}px`,
        transform: `scale(${scale})`,
      });
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(place);
    return () => observer.disconnect();
  }, [isBest, isPhone]);
  return (
    <div ref={screen} className="youtube-screen">
      {children}
    </div>
  );
};

const NAMES: Record<string, string> = {
  highres: '4320p',
  hd2880: '2880p',
  hd2160: '2160p (4K)',
  hd1440: '1440p',
  hd1080: '1080p',
  hd720: '720p',
  large: '480p',
  medium: '360p',
  small: '240p',
  tiny: '144p',
};
/** What plays now, and the best that this video has. */
export function youTubeQuality(now: string | undefined, all: string[] | undefined): string {
  const name = NAMES[now ?? ''];
  if (!name) return '-';
  const best = NAMES[all?.[0] ?? ''];
  return best && best !== name ? `${name} of ${best}` : name;
}
