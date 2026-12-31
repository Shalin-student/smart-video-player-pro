import { drawTaara } from './taara';

/** Taara on a timeline: she runs while something plays, and sits down when it stops. */
export interface Runner {
  run: (facing: 1 | -1) => void;
  sit: () => void;
}

const [WIDTH, HEIGHT, TALL] = [72, 82, 54];

export function runner(canvas: HTMLCanvasElement): Runner {
  const context = canvas.getContext('2d')!;
  const dense = Math.min(3, window.devicePixelRatio || 1);
  canvas.width = WIDTH * dense;
  canvas.height = HEIGHT * dense;
  let facing: 1 | -1 = 1;
  let frame = 0;
  const paint = (pose: 'run' | 'sit', seconds: number) => {
    context.setTransform(dense, 0, 0, dense, 0, 0);
    context.clearRect(0, 0, WIDTH, HEIGHT);
    drawTaara(context, WIDTH / 2, HEIGHT - 6, TALL, { pose, time: seconds, clock: seconds, facing }, 0);
  };
  const step = (now: number) => {
    if (!canvas.isConnected) return;
    paint('run', now / 1000);
    frame = requestAnimationFrame(step);
  };
  paint('sit', 0);
  return {
    run: (to) => {
      facing = to;
      frame ||= requestAnimationFrame(step);
    },
    sit: () => {
      cancelAnimationFrame(frame);
      frame = 0;
      paint('sit', 0);
    },
  };
}
