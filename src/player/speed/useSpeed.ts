import { useSyncExternalStore } from 'react';
import { SpeedController, SpeedSnapshot } from './SpeedController';

/** Reads one value of the speed. The component renders again only when that value changes. */
export function useSpeed<T>(controller: SpeedController, pick: (speed: SpeedSnapshot) => T): T {
  return useSyncExternalStore(controller.subscribe, () => pick(controller.getSnapshot()));
}

export function formatSpeed(rate: number): string {
  return `${Number(rate.toFixed(2))}×`;
}
