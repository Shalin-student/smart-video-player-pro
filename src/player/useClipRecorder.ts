import { RefObject, useCallback, useEffect, useRef, useState } from 'react';
import { formatTime } from '../utils/format';
import { downloadUrl, fileNamePart } from './capture';
import { originals } from './speed/originals';
import { SpeedController } from './speed/SpeedController';

type CapturableVideo = HTMLVideoElement & { captureStream?: () => MediaStream };

/** Saves the A-B part of a lecture as a .webm file. It is recorded at 1x and then downloaded. */
export function useClipRecorder(video: RefObject<HTMLVideoElement | null>, speed: SpeedController, say: (text: string) => void) {
  const [recording, setRecording] = useState(false);
  const stop = useRef<((save: boolean) => void) | null>(null);

  useEffect(() => () => stop.current?.(false), []);

  const record = useCallback(
    (title: string, a: number, b: number) => {
      const el = video.current as CapturableVideo | null;
      if (stop.current) return;
      if (!el?.captureStream || typeof MediaRecorder === 'undefined') {
        say('This browser cannot record clips');
        return;
      }
      const chunks: Blob[] = [];
      const best = 'video/webm;codecs=vp9,opus';
      let recorder: MediaRecorder;
      try {
        recorder = new MediaRecorder(el.captureStream(), {
          mimeType: MediaRecorder.isTypeSupported(best) ? best : 'video/webm',
        });
      } catch {
        say('Could not start the clip recording');
        return;
      }
      const timer = window.setInterval(() => {
        if (el.currentTime >= b || el.ended || !el.isConnected) stop.current?.(el.isConnected);
      }, 60);
      stop.current = (save) => {
        stop.current = null;
        window.clearInterval(timer);
        recorder.onstop = () => {
          if (!save || chunks.length === 0) return;
          const url = URL.createObjectURL(new Blob(chunks, { type: 'video/webm' }));
          const time = (t: number) => formatTime(t).replace(/:/g, '-');
          downloadUrl(url, `${fileNamePart(title, 32)}_clip_${time(a)}_${time(b)}.webm`);
          window.setTimeout(() => URL.revokeObjectURL(url), 1500);
          say('Clip downloaded');
        };
        if (recorder.state !== 'inactive') recorder.stop();
        originals.pause(el);
        speed.setRecording(false);
        setRecording(false);
      };
      recorder.ondataavailable = (event) => event.data.size > 0 && chunks.push(event.data);
      recorder.onerror = () => stop.current?.(false);

      setRecording(true);
      speed.setRecording(true);
      say(`Recording ${formatTime(a)} to ${formatTime(b)}…`);
      el.currentTime = a;
      recorder.start(200);
      void originals.play(el).catch(() => stop.current?.(false));
    },
    [video, speed, say]
  );

  const cancel = useCallback(() => stop.current?.(false), []);
  return { recording, record, cancel };
}
