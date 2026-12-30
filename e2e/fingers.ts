import type { CDPSession } from 'playwright-core';
import { type Point, wait } from './app';

/** Real touches of one or more fingers. Each finger has its own list of points. */
export class Fingers {
  constructor(private readonly cdp: CDPSession) {}
  private send(type: 'touchStart' | 'touchMove' | 'touchEnd', points: Point[]) {
    return this.cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
  }
  async move(paths: Point[][], hold = 0) {
    await this.send(
      'touchStart',
      paths.map((path) => path[0])
    );
    if (hold) await wait(hold);
    for (let i = 1; i < paths[0].length; i++) {
      for (let part = 1; part <= 5; part++) {
        await this.send(
          'touchMove',
          paths.map((path) => [
            path[i - 1][0] + ((path[i][0] - path[i - 1][0]) * part) / 5,
            path[i - 1][1] + ((path[i][1] - path[i - 1][1]) * part) / 5,
          ])
        );
        await wait(12);
      }
    }
    await this.send('touchEnd', []);
  }
  async tap(at: Point) {
    await this.send('touchStart', [at]);
    await wait(40);
    await this.send('touchEnd', []);
  }
  async hold(at: Point, ms: number, during: () => Promise<void>) {
    await this.send('touchStart', [at]);
    await wait(ms);
    await during();
    await this.send('touchEnd', []);
  }
}
