import React, { useEffect, useRef } from 'react';
import { pointOn, Shape, standOn } from '../../../game/way';
import { drawTaara, flairOf, SECONDS, Stance } from '../../../universe/taara';

interface WalkerProps {
  shape: Shape;
  /** The road on which she is. */
  nr: number;
  /** How much of this road is done, from 0 to 1. */
  part: number;
  /** The yellow part of the road, which grows with her steps. */
  lit: React.RefObject<SVGPathElement | null>;
  rating: number;
  goal: string;
  left: number;
  isStill: boolean;
}

const BEAT_S = 0.6;
const RUN_S = 1.38;
/** Her picture is larger than she is: she jumps, and her scarf flies. All numbers are parts of her height. */
const BOX = { width: 1.24, height: 1.42, x: 0.62, y: 1.27 };

/** Taara stands on the road where the student is. She runs there as soon as somebody looks, and jumps for joy when somebody clicks on her. */
export const Walker: React.FC<WalkerProps> = ({ shape, nr, part, lit, rating, goal, left, isStill }) => {
  const canvas = useRef<HTMLCanvasElement>(null);
  const place = useRef<HTMLDivElement>(null);
  const joyFrom = useRef(-Infinity);
  const tall = shape.isNarrow ? 72 : 112;
  const start = standOn(shape, nr, 0);
  const end = standOn(shape, nr, part);
  const goalSide = pointOn(shape.roads[nr], end).x > shape.width / 2 ? 'left' : 'right';
  const { width } = shape;

  useEffect(() => {
    const road = shape.roads[nr];
    const element = canvas.current!;
    const context = element.getContext('2d')!;
    const dense = Math.min(3, Math.max(1.5, window.devicePixelRatio || 1));
    element.width = Math.round(BOX.width * tall * dense);
    element.height = Math.round(BOX.height * tall * dense);
    const flair = flairOf(rating);
    const runFrom = BEAT_S + SECONDS.hop;
    const arrival = runFrom + RUN_S;
    let frame = 0;
    let last = 0;
    let clock = 0;
    const show = (stance: Stance, way: number) => {
      const { x, y } = pointOn(road, way);
      place.current!.style.transform = `translate(${x - BOX.x * tall}px, ${y - BOX.y * tall}px)`;
      if (lit.current) lit.current.style.strokeDashoffset = String(1 - way);
      place.current!.classList.toggle('is-there', way === end);
      context.setTransform(dense, 0, 0, dense, 0, 0);
      context.clearRect(0, 0, element.width, element.height);
      drawTaara(context, BOX.x * tall, BOX.y * tall, tall, stance, flair);
    };
    /** She looks along the road. At the end of a land it goes straight down, and she looks into the land. */
    const facingAt = (way: number): 1 | -1 => {
      const { side, x } = pointOn(road, way);
      return (side || (x > width / 2 ? -1 : 1)) < 0 ? -1 : 1;
    };
    const draw = (now: number) => {
      clock += Math.min(60, now - (last || now)) / 1000;
      last = now;
      const run = Math.max(0, Math.min(1, (clock - runFrom) / RUN_S));
      const way = start + (end - start) * (run < 0.5 ? 2 * run * run : 1 - 2 * (1 - run) ** 2);
      const joy = clock - joyFrom.current;
      const stance = (): [Stance['pose'], number, boolean?] => {
        if (clock < BEAT_S) return ['sit', clock];
        if (clock < runFrom) return ['hop', clock - BEAT_S];
        if (clock < arrival) return ['run', clock - runFrom];
        if (joy < SECONDS.victory) return ['victory', joy];
        if (joy < SECONDS.victory + SECONDS.settle) return ['settle', joy - SECONDS.victory, true];
        if (clock < arrival + SECONDS.settle) return ['settle', clock - arrival];
        return ['sit', clock];
      };
      const [pose, time, isFromStanding] = stance();
      show({ pose, time, clock, facing: facingAt(way), isFromStanding }, way);
      frame = requestAnimationFrame(draw);
    };
    if (isStill) {
      show({ pose: 'sit', time: 0, clock: 0, facing: facingAt(end) }, end);
      return;
    }
    // She waits at the last badge until the land comes into view, and rests when it leaves
    show({ pose: 'sit', time: 0, clock: 0, facing: facingAt(start) }, start);
    const jump = () => clock > arrival && (joyFrom.current = clock);
    element.addEventListener('pointerdown', jump);
    const watcher = new IntersectionObserver(
      ([entry]) => {
        cancelAnimationFrame(frame);
        last = 0;
        if (entry.isIntersecting) frame = requestAnimationFrame(draw);
      },
      { threshold: 0.6 }
    );
    watcher.observe(element);
    return () => {
      watcher.disconnect();
      element.removeEventListener('pointerdown', jump);
      cancelAnimationFrame(frame);
      joyFrom.current = -Infinity;
    };
    // The shape is a new object every time, but it only changes with the width
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [width, nr, start, end, tall, rating, isStill, lit]);

  return (
    <div ref={place} className={`walker is-${goalSide}`} data-testid="walker" style={{ width: BOX.width * tall, height: BOX.height * tall }}>
      <canvas ref={canvas} role="img" aria-label="Taara" />
      <span className="walker-says" style={{ bottom: tall * 0.66, [goalSide === 'left' ? 'right' : 'left']: tall * 1.04 }}>
        <b className="num">{left.toLocaleString('en-IN')}</b> {left === 1 ? 'point' : 'points'}
        <br />
        to {goal}
      </span>
    </div>
  );
};
