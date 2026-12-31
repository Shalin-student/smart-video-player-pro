import React, { useLayoutEffect, useRef, useState } from 'react';
import type { Ahead } from '../../../game/ranks';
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
  /** Where she walks to. Null at the end of the road: she sits at the feet of GOD. */
  ahead: Ahead | null;
  isStill: boolean;
}

const BEAT_S = 0.6;
const RUN_S = 1.38;
/** Her picture is larger than she is: she jumps, and her scarf flies. All numbers are parts of her height. */
const BOX = { width: 1.24, height: 1.42, x: 0.62, y: 1.27 };
/** Her words are next to her helmet. All numbers are parts of her height, from the lower side of her picture and from its edge. */
const WORDS = { up: 0.66, side: 1.04 };
const LOWEST_PX = 140;

/** So far down her words have to go until they hide neither the words of a rank nor a stone. */
function wayDown(words: HTMLElement, feet: { x: number; y: number }, tall: number, isOnTheLeft: boolean): number {
  const land = words.closest('.land')!;
  const frame = land.getBoundingClientRect();
  const others: DOMRect[] = [...land.querySelectorAll('.stone')].map((stone) => stone.getBoundingClientRect());
  for (const text of land.querySelectorAll('.stop-text')) {
    const nodes = document.createTreeWalker(text, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    while (nodes.nextNode()) {
      range.selectNode(nodes.currentNode);
      others.push(...range.getClientRects());
    }
  }
  const { offsetWidth: width, offsetHeight: height } = words;
  const picture = frame.left + feet.x - BOX.x * tall;
  const left = isOnTheLeft ? picture + (BOX.width - WORDS.side) * tall - width : picture + WORDS.side * tall;
  const top = frame.top + feet.y + (BOX.height - BOX.y - WORDS.up) * tall - height;
  const isFree = (down: number) =>
    others.every((box) => box.right < left - 3 || box.left > left + width + 3 || box.bottom < top + down + 2 || box.top > top + down + height + 2);
  for (let down = 0; down < LOWEST_PX; down += 4) if (isFree(down)) return down;
  return 0;
}

/** Taara stands on the road where the student is. She runs there as soon as somebody looks, and jumps for joy when somebody clicks on her. */
export const Walker: React.FC<WalkerProps> = ({ shape, nr, part, lit, rating, ahead, isStill }) => {
  const canvas = useRef<HTMLCanvasElement>(null);
  const place = useRef<HTMLDivElement>(null);
  const words = useRef<HTMLSpanElement>(null);
  const [down, setDown] = useState(0);
  const joyFrom = useRef(-Infinity);
  const start = standOn(shape, nr, 0);
  const end = standOn(shape, nr, part);
  const goalSide = pointOn(shape.roads[nr], end).x > shape.width / 2 ? 'left' : 'right';
  const { width, tall } = shape;

  useLayoutEffect(() => {
    let isGone = false;
    const look = () => !isGone && setDown(wayDown(words.current!, pointOn(shape.roads[nr], end), tall, goalSide === 'left'));
    look();
    // The letters can still change their width
    void document.fonts.ready.then(look);
    return () => {
      isGone = true;
    };
    // The shape is a new object every time, but it only changes with the width
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [width, nr, end, tall, goalSide, rating]);

  // Before the first picture, so that she never stands in the corner of the land
  useLayoutEffect(() => {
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
      <span
        ref={words}
        className={`walker-says ${down > 24 ? 'is-low' : ''}`}
        style={{ bottom: tall * WORDS.up - down, [goalSide === 'left' ? 'right' : 'left']: tall * WORDS.side }}
      >
        {ahead ? (
          <>
            <b className="num">{(ahead.at - rating).toLocaleString('en-IN')}</b> {ahead.at - rating === 1 ? 'point' : 'points'}
            <br />
            to {ahead.name}
          </>
        ) : (
          <>
            <b>You did it!</b>
            <br />
            The road ends here
          </>
        )}
      </span>
    </div>
  );
};
