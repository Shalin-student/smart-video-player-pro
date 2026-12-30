import type { Camera } from './Camera';
import { Spot, STAR } from './layout';
import type { Painter } from './Painter';
import { Cluster, Moon, moonPlaces, Sky, Star } from './sky';

export type Target = { kind: 'moon'; star: Star; moon: Moon } | { kind: 'star'; star: Star } | { kind: 'cluster'; cluster: Cluster };

/** Below this size (in pixels) nobody can aim at one star, only at a whole playlist. */
const TOO_SMALL = 4;

/** What is under this point of the screen. `reach` is how far a finger or a mouse may miss, in pixels. */
export function pick(at: Spot, camera: Camera, sky: Sky, painter: Pick<Painter, 'labels'>, seconds: number, reach: number): Target | null {
  const { zoom } = camera.view;
  const point = camera.toSky(at);
  const far = reach / zoom;
  const byName = painter.labels.find(({ box }) => at.x >= box.x && at.x <= box.x + box.width && at.y >= box.y && at.y <= box.y + box.height);
  if (STAR * zoom < TOO_SMALL) {
    const cluster = sky.clusters.find(({ x, y, radius }) => Math.hypot(x - point.x, y - point.y) < radius + far) ?? byName?.cluster;
    return cluster ? { kind: 'cluster', cluster } : null;
  }
  let star: Star | null = null;
  let nearest = Infinity;
  for (const cluster of sky.clusters) {
    if (Math.hypot(cluster.x - point.x, cluster.y - point.y) > cluster.radius + far + 60) continue;
    for (const one of cluster.stars) {
      const distance = Math.hypot(one.x - point.x, one.y - point.y);
      if (zoom > 0.5 && one.moons.length > 0 && distance < one.radius * 2.9 + far) {
        const places = moonPlaces(one, seconds);
        const i = places.findIndex((place) => Math.hypot(place.x - point.x, place.y - point.y) < 5 + far * 0.7);
        if (i >= 0) return { kind: 'moon', star: one, moon: one.moons[i] };
      }
      if (distance < one.radius * 1.35 + far && distance < nearest) {
        nearest = distance;
        star = one;
      }
    }
  }
  if (star) return { kind: 'star', star };
  return byName ? { kind: 'cluster', cluster: byName.cluster } : null;
}
