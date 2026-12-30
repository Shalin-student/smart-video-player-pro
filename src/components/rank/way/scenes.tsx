import React from 'react';
import type { Shape } from '../../../game/way';
import * as T from './things';

/** How the ground of a land ends at its horizon. */
type Edge = 'hills' | 'dunes' | 'drifts' | 'bushes' | 'steps' | 'fort' | 'clouds';

interface Scene {
  sky: string;
  /** The letters in the sky. */
  ink: string;
  edge: Edge;
  /** Far away, behind the gate. `k` is the size: 1 on a computer, smaller on a phone. */
  far: (shape: Shape, k: number) => React.ReactNode;
  /** One thing beside every rank, when there is room for it. */
  near: [React.FC<Thing>, React.FC<Thing>, React.FC<Thing>];
}
interface Thing {
  x: number;
  y: number;
  s?: number;
}

const wave = (width: number, y: number, high: number, long: number, turn: number): string => {
  const steps = Math.ceil(width / 14);
  let path = `M-6 ${y}`;
  for (let i = 0; i <= steps; i++) {
    const x = (width * i) / steps;
    path += `L${x.toFixed(1)} ${(y - high * (0.62 * Math.sin(x / long + turn) + 0.38 * Math.sin(x / (long * 0.43) + turn * 2.3))).toFixed(1)}`;
  }
  return `${path}L${width + 6} ${y}`;
};

/** The line on which a piece of ground begins. */
export function edgeOf(edge: Edge, { width, isNarrow }: Shape, y: number, nr: number): string {
  const k = isNarrow ? 0.66 : 1;
  if (edge === 'hills') return wave(width, y, 11 * k, 104 * k, nr * 1.9 + 0.6);
  if (edge === 'drifts') return wave(width, y, 9 * k, 150 * k, nr * 2.7 + 1);
  if (edge === 'dunes') {
    const long = 210 * k;
    let path = `M-6 ${y}`;
    for (let x = -((nr * 71) % long); x < width; x += long)
      path += `C${x + long * 0.3} ${y} ${x + long * 0.46} ${y - 6 * k} ${x + long * 0.6} ${y - 20 * k}C${x + long * 0.68} ${y - 8 * k} ${x + long * 0.8} ${y} ${x + long} ${y}`;
    return `${path}V${y}`;
  }
  if (edge === 'bushes' || edge === 'clouds') {
    const sizes = edge === 'bushes' ? [22, 15, 26, 18, 13] : [34, 24, 42, 28, 20];
    const flat = edge === 'bushes' ? 0.86 : 0.62;
    let path = `M-6 ${y}`;
    for (let x = -6, i = nr; x < width + 6; i++) {
      const r = sizes[i % sizes.length] * k;
      path += `a${r} ${(r * flat).toFixed(1)} 0 0 1 ${2 * r} 0`;
      x += 2 * r;
    }
    return path;
  }
  if (edge === 'fort') {
    const wide = 30 * k;
    return `M-6 ${y}h${-(nr * 11)}${T.merlons(Math.ceil((width + 12 + nr * 11) / wide), wide, 17 * k)}`;
  }
  // Terraces of a city
  const widths = [96, 58, 132, 74, 110, 48];
  const heights = [0, 13, 4, 18, 8, 15];
  let path = `M-6 ${y}`;
  for (let x = -6, i = nr * 2; x < width + 6; i++) {
    x += widths[i % 6] * k;
    path += `V${(y - heights[i % 6] * k).toFixed(1)}H${x.toFixed(1)}`;
  }
  return path;
}

/** A place between the title and the gate, from 0 to 1. On a phone the title is higher than everything else. */
const spot = ({ isNarrow, gate }: Shape, part: number) => {
  const from = isNarrow ? 14 : 330;
  return from + (gate.x - (isNarrow ? 70 : 112) - from) * part;
};
/** There is room for more than the most important things. */
const isRoomy = (shape: Shape) => spot(shape, 1) - spot(shape, 0) > 430;

const stars = (shape: Shape, places: [number, number, number][]) =>
  places.map(([x, y, s], i) => <T.Star key={i} x={shape.width * x} y={shape.horizon * y} s={s * (shape.isNarrow ? 0.75 : 1)} />);
const ridge = (shape: Shape, high: number, long: number, turn: number) =>
  `${wave(shape.width, shape.horizon - high, high * 0.42, long, turn)}V${shape.horizon + 40}H-6z`;

export const SCENES: Scene[] = [
  {
    sky: '#fff0b8',
    ink: '#0a0a0a',
    edge: 'hills',
    far: (shape, k) => (
      <>
        <T.Sun x={spot(shape, isRoomy(shape) ? 0.5 : 0.72)} y={shape.horizon - 26 * k} s={k * 0.95} />
        {!shape.isTiny && <T.Birds x={spot(shape, shape.isNarrow ? 0.98 : 0.8)} y={shape.horizon * (shape.isNarrow ? 0.2 : 0.3)} s={k * 0.9} />}
        <path d={ridge(shape, 46 * k, 120 * k, 0.4)} fill="#d8f5c8" />
        <path d={ridge(shape, 22 * k, 86 * k, 2.6)} fill="#c0efc4" />
        <T.Hut x={spot(shape, isRoomy(shape) ? 0.17 : 0.4)} y={shape.horizon + 6} s={k} />
        <T.Palm x={spot(shape, isRoomy(shape) ? 0.31 : 0.1)} y={shape.horizon + 6} s={k * 0.9} />
        {isRoomy(shape) && <T.Hut x={spot(shape, 0)} y={shape.horizon + 8} s={-0.74} />}
        {isRoomy(shape) && <T.Palm x={shape.width * 0.955} y={shape.horizon + 6} />}
      </>
    ),
    near: [T.Tree, T.Boat, T.Tree],
  },
  {
    sky: '#ffdcb0',
    ink: '#0a0a0a',
    edge: 'dunes',
    far: (shape, k) => (
      <>
        <T.RedSun x={spot(shape, isRoomy(shape) ? 0.46 : 0.72)} y={shape.horizon - 40 * k} s={k} />
        <path d={`${edgeOf('dunes', shape, shape.horizon - 22 * k, 1)}V${shape.horizon + 40}H-6z`} fill="#ffd0a0" />
        <T.Temple x={spot(shape, isRoomy(shape) ? 0.16 : 0.36)} y={shape.horizon + 4} s={k * 0.86} />
        <T.Cactus x={spot(shape, isRoomy(shape) ? 0.74 : 0.08)} y={shape.horizon + 6} s={k * 0.8} />
        {isRoomy(shape) && <T.Temple x={spot(shape, 0.02)} y={shape.horizon + 4} s={0.6} />}
        {isRoomy(shape) && <T.Cactus x={shape.width * 0.96} y={shape.horizon + 8} s={-1} />}
      </>
    ),
    near: [T.Fire, T.Target, T.Lotus],
  },
  {
    sky: '#cfe9ff',
    ink: '#0a0a0a',
    edge: 'drifts',
    far: (shape, k) => (
      <>
        <T.Mountain x={spot(shape, isRoomy(shape) ? 0.17 : 0.36)} y={shape.horizon + 14} s={k * (isRoomy(shape) ? 1.02 : 0.8)} />
        <T.Mountain x={spot(shape, isRoomy(shape) ? 0.56 : 0.82)} y={shape.horizon + 14} s={-k * (isRoomy(shape) ? 1.3 : 1.1)} />
        {isRoomy(shape) && <T.Mountain x={shape.width * 0.19} y={shape.horizon + 14} s={0.74} />}
        {isRoomy(shape) && <T.Mountain x={shape.width * 0.97} y={shape.horizon + 14} s={0.9} />}
        <T.Cloud x={spot(shape, isRoomy(shape) ? 0.4 : 0.6)} y={shape.horizon * (shape.isNarrow ? 0.72 : 0.6)} s={k * 0.72} />
        <T.Kite x={spot(shape, isRoomy(shape) ? 0.77 : 1)} y={shape.horizon * (shape.isNarrow ? 0.2 : 0.24)} s={k * (shape.isNarrow ? 0.9 : 0.9)} />
      </>
    ),
    near: [T.Pines, T.Statue, T.Signs],
  },
  {
    sky: '#2c1a63',
    ink: '#ffffff',
    edge: 'bushes',
    far: (shape, k) => (
      <>
        <T.Moon x={spot(shape, isRoomy(shape) ? 0.54 : 0.78)} y={shape.horizon - 78 * k} s={k * 0.92} />
        {stars(shape, [
          [0.43, 0.16, 0.8],
          [0.6, 0.4, 0.62],
          [0.66, 0.13, 0.9],
          [0.95, 0.24, 0.8],
          [0.05, 0.74, 0.6],
        ])}
        <T.Observatory x={spot(shape, isRoomy(shape) ? 0.15 : 0.36)} y={shape.horizon - 14 * k} s={k * 0.8} />
      </>
    ),
    near: [T.Crystals, T.GoldTree, T.Swan],
  },
  {
    sky: '#ffeaf1',
    ink: '#0a0a0a',
    edge: 'steps',
    far: (shape, k) => (
      <>
        <T.WindPalace
          x={spot(shape, isRoomy(shape) ? 0.37 : 0.5)}
          y={shape.horizon + 6}
          s={k * (shape.isNarrow ? 0.72 * (shape.isTiny ? 0.86 : 1) : 1)}
        />
        {isRoomy(shape) && <T.Pavilion x={spot(shape, 0.09)} y={shape.horizon + 4} s={0.9} />}
        {isRoomy(shape) && <T.Pavilion x={shape.width * 0.2} y={shape.horizon + 4} s={0.62} />}
        {isRoomy(shape) && <T.Balloon x={spot(shape, 0.74)} y={shape.horizon * 0.62} s={0.9} />}
        {isRoomy(shape) && <T.Balloon x={shape.width * 0.955} y={shape.horizon * 0.5} s={0.62} />}
      </>
    ),
    near: [T.Chess, T.Scroll, T.Fountain],
  },
  {
    sky: '#2547d0',
    ink: '#ffffff',
    edge: 'fort',
    far: (shape, k) => (
      <>
        <T.Firework x={spot(shape, isRoomy(shape) ? 0.45 : 0.74)} y={shape.horizon * (shape.isNarrow ? 0.64 : 0.3)} s={k} />
        <T.Firework x={spot(shape, isRoomy(shape) ? 0.78 : 1)} y={shape.horizon * (shape.isNarrow ? 0.16 : 0.2)} s={k * 0.72} />
        {isRoomy(shape) && <T.Firework x={shape.width * 0.96} y={shape.horizon * 0.3} s={0.86} />}
        <path d={`${edgeOf('fort', shape, shape.horizon - 34 * k, 1)}V${shape.horizon + 40}H-6z`} fill="#ffe7a6" />
        <T.Tower x={spot(shape, isRoomy(shape) ? 0.31 : 0.42)} y={shape.horizon + 10} s={k * 0.94} />
        {isRoomy(shape) && <T.Tower x={spot(shape, 0.1)} y={shape.horizon + 10} s={0.7} />}
        {isRoomy(shape) && <T.Tower x={spot(shape, 0.6)} y={shape.horizon + 10} s={0.8} />}
      </>
    ),
    near: [T.Shield, T.Elephant, T.Wheel],
  },
  {
    sky: '#150d38',
    ink: '#ffffff',
    edge: 'clouds',
    far: (shape, k) => (
      <>
        {stars(
          shape,
          [
            [0.36, 0.2, 1],
            [0.49, 0.74, 0.6],
            [0.64, 0.6, 0.8],
            [0.66, 0.14, 0.62],
            [0.95, 0.16, 1],
            [0.97, 0.62, 0.6],
            [0.05, 0.76, 0.7],
            [0.2, 0.68, 0.5],
          ].filter(([, y]) => !shape.isTiny || y < 0.3) as [number, number, number][]
        )}
        <T.Planet x={spot(shape, 0.32)} y={shape.horizon * (shape.isNarrow ? 0.74 : 0.52)} s={k * (shape.isNarrow ? 0.9 : 1.1)} />
        <T.Rocket x={spot(shape, isRoomy(shape) ? 0.63 : 0.86)} y={shape.horizon * (shape.isNarrow ? 0.78 : 0.56)} s={k * 0.86} />
      </>
    ),
    near: [T.Globe, T.Crown, T.Lamp],
  },
];
