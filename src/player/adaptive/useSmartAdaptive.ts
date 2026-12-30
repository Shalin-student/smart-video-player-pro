import { useEffect, useRef } from 'react';
import { getPlayableFile } from '../../lib/mediaVault';
import { SubtitleCue, VideoItem } from '../../types/player';
import { SpeedController } from '../speed/SpeedController';
import { AdaptiveDriver, ScanWorker } from './AdaptiveDriver';
import { loadPlan, savePlan } from './speedMapStore';

const createWorker = () => new Worker(new URL('./scan.worker.ts', import.meta.url), { type: 'module' }) as unknown as ScanWorker;

const NO_CUES: SubtitleCue[] = [];

interface Options {
  on: boolean;
  speed: SpeedController;
  video: VideoItem | null;
  playing: boolean;
  cues: SubtitleCue[] | undefined;
  cueOffset: number;
  getTime: () => number;
  onPeaks: (videoId: string, peaks: number[]) => void;
}

export function useSmartAdaptive({ on, speed, video, playing, cues = NO_CUES, cueOffset, getTime, onPeaks }: Options): AdaptiveDriver {
  const driverRef = useRef<AdaptiveDriver | null>(null);
  driverRef.current ??= new AdaptiveDriver({ speed, getTime, createWorker, loadPlan, savePlan, onPeaks });
  const driver = driverRef.current;

  const videoId = video?.id;
  const isLocal = video?.sourceType === 'local';
  const ready = Boolean(video && (!isLocal || video.src));
  const latest = useRef({ cues, cueOffset, duration: video?.duration ?? 0 });
  latest.current = { cues, cueOffset, duration: video?.duration ?? 0 };

  useEffect(() => {
    if (!on || !videoId || !ready) return;
    const { cues: nowCues, cueOffset: nowOffset, duration } = latest.current;
    void driver.open({ videoId, duration, getFile: isLocal ? () => getPlayableFile(videoId) : null }, nowCues, nowOffset);
    return () => driver.close();
  }, [driver, on, videoId, isLocal, ready]);

  useEffect(() => driver.setCaptions(cues, cueOffset), [driver, cues, cueOffset]);
  useEffect(() => driver.setPlaying(playing), [driver, playing]);
  return driver;
}
