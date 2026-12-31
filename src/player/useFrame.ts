import { RefObject, useLayoutEffect, useState } from 'react';

export interface Frame {
  left: number;
  top: number;
  width: number;
  height: number;
  aspect: number;
}

/** Where the picture really is inside the player: drawings must stay on it when the size changes. */
export function useFrame(picture: RefObject<HTMLElement | null>, video: RefObject<HTMLVideoElement | null>, on: boolean) {
  const [frame, setFrame] = useState<Frame | null>(null);
  useLayoutEffect(() => {
    const area = picture.current;
    if (!area || !on) return;
    const measure = () => {
      const { clientWidth: w, clientHeight: h } = area;
      if (w === 0 || h === 0) return;
      const el = video.current;
      const aspect = el && el.videoWidth > 0 ? el.videoWidth / el.videoHeight : 16 / 9;
      const width = Math.min(w, h * aspect);
      const height = width / aspect;
      setFrame({ left: (w - width) / 2, top: (h - height) / 2, width, height, aspect });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(area);
    return () => observer.disconnect();
  }, [picture, video, on]);
  return frame;
}
