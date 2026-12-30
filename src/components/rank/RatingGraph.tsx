import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { daysBetween, shiftDay } from '../../game/calendar';
import { FIRST_STAR, rankAt, RANKS, STAR_STEP } from '../../game/ranks';
import { START_RATING } from '../../game/rating';
import { parseLocalDateKey } from '../../lib/playlistAnalytics';

interface RatingGraphProps {
  history: [day: string, rating: number][];
  today: string;
  rating: number;
}

const RANGES = [
  [30, '30 days'],
  [90, '3 months'],
  [100_000, 'All'],
] as const;
const HEIGHT = 300;
const PAD = { top: 14, right: 14, bottom: 26, left: 46 };
/** With more points than this, only the line is drawn. */
const MANY = 45;

const dayName = (key: string, long = false) =>
  parseLocalDateKey(key).toLocaleDateString(
    undefined,
    long ? { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' } : { day: 'numeric', month: 'short' }
  );

/** The width of an element, also when the window changes. The letters of the graph then keep their size. */
function useWidth(): [React.RefObject<HTMLDivElement | null>, number] {
  const box = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = box.current!;
    const look = () => setWidth(el.clientWidth);
    look();
    const observer = new ResizeObserver(look);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [box, width];
}

/** Every step between two ranks that a graph can show: the titles, then the stars. */
function bandsBetween(low: number, high: number): { from: number; to: number; color: string; name: string }[] {
  const starts = RANKS.map((rank) => rank.from);
  for (let at = FIRST_STAR; at < high; at += STAR_STEP) starts.push(at);
  return starts
    .map((from, i) => ({ from, to: starts[i + 1] ?? Infinity, color: rankAt(from).color, name: rankAt(from).name }))
    .filter((band) => band.to > low && band.from < high);
}

/** The rating of every day, like on the coding sites: the line climbs through the colours of the ranks. */
export const RatingGraph: React.FC<RatingGraphProps> = ({ history, today, rating }) => {
  const [range, setRange] = useState<number>(RANGES[0][0]);
  const [box, width] = useWidth();
  const [chosen, setChosen] = useState<number | null>(null);

  const points = useMemo(() => {
    const all = history.length > 0 ? [...history] : [[today, START_RATING] as [string, number]];
    if (all[all.length - 1][0] < today) all.push([today, rating]);
    const start = shiftDay(today, -range);
    const from = Math.max(
      0,
      all.findIndex(([key]) => key >= start)
    );
    // What the rating was before the first day, so the line does not begin in the air
    const before = all[from - 1];
    const shown = all.slice(from);
    if (before) return [[start, before[1]] as [string, number], ...shown];
    return [[shiftDay(shown[0][0], -1), START_RATING] as [string, number], ...shown];
  }, [history, today, rating, range]);

  const ratings = points.map((point) => point[1]);
  const [least, most] = [Math.min(...ratings), Math.max(...ratings)];
  const room = Math.max(60, (220 - (most - least)) / 2);
  const [low, high] = [Math.max(0, least - room), most + room];
  const [first, last] = [points[0][0], points[points.length - 1][0]];
  const days = Math.max(1, daysBetween(first, last));
  const inner = Math.max(1, width - PAD.left - PAD.right);
  const x = (key: string) => PAD.left + (daysBetween(first, key) / days) * inner;
  const y = (value: number) => PAD.top + (1 - (value - low) / (high - low)) * (HEIGHT - PAD.top - PAD.bottom);
  const bands = bandsBetween(low, high);
  const line = points.map(([key, value], i) => `${i === 0 ? 'M' : 'L'}${x(key).toFixed(1)} ${y(value).toFixed(1)}`).join('');

  const pick = (clientX: number, svg: SVGSVGElement) => {
    const at = clientX - svg.getBoundingClientRect().left;
    let nearest = 0;
    points.forEach(([key], i) => {
      if (Math.abs(x(key) - at) < Math.abs(x(points[nearest][0]) - at)) nearest = i;
    });
    setChosen(nearest);
  };
  const current = chosen === null ? null : points[Math.min(chosen, points.length - 1)];
  const change = current && chosen! > 0 ? current[1] - points[chosen! - 1][1] : 0;
  const gained = ratings[ratings.length - 1] - ratings[0];
  const steps = Math.min(days, width < 520 ? 2 : 4);
  const labels = Array.from({ length: steps + 1 }, (_, i) => shiftDay(first, Math.round((days * i) / steps)));

  return (
    <div className="graph">
      <div className="card-bar">
        <p className="readout" aria-live="polite" data-testid="graph-readout">
          {current ? (
            <>
              {dayName(current[0], true)}: <b className="num">{current[1]}</b> {rankAt(current[1]).name}
              {change !== 0 && ` (${change > 0 ? '+' : '−'}${Math.abs(change)})`}
            </>
          ) : (
            <>
              <b className="num">
                {gained >= 0 ? '+' : '−'}
                {Math.abs(gained)}
              </b>{' '}
              since {dayName(first)}
            </>
          )}
        </p>
        <div className="segment" role="group" aria-label="Range">
          {RANGES.map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={range === value}
              onClick={() => {
                setRange(value);
                setChosen(null);
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div ref={box} className="graph-box">
        {width > 0 && (
          <svg
            width={width}
            height={HEIGHT}
            role="img"
            aria-label={`Rating from ${ratings[0]} to ${ratings[ratings.length - 1]} since ${dayName(first, true)}. Use the arrow keys to read every day.`}
            tabIndex={0}
            onPointerMove={(event) => pick(event.clientX, event.currentTarget)}
            onPointerDown={(event) => pick(event.clientX, event.currentTarget)}
            onPointerLeave={() => setChosen(null)}
            onBlur={() => setChosen(null)}
            onKeyDown={(event) => {
              const by = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
              if (!by) return;
              event.preventDefault();
              setChosen((at) => Math.max(0, Math.min(points.length - 1, at === null ? points.length - 1 : at + by)));
            }}
          >
            {bands.map((band) => {
              const top = Math.max(PAD.top, y(Math.min(high, band.to)));
              const bottom = Math.min(HEIGHT - PAD.bottom, y(Math.max(low, band.from)));
              // The name stands on the right, or on the left when the line runs through it there
              const room = band.name.length * 7 + 26;
              const isHidden = points.some(([key, value]) => x(key) > PAD.left + inner - room && y(value) > top - 8 && y(value) < top + 26);
              return (
                <g key={band.from}>
                  <rect x={PAD.left} y={top} width={inner} height={Math.max(0, bottom - top)} fill={band.color} className="graph-band" />
                  {bottom - top > 18 && (
                    <text
                      x={isHidden ? PAD.left + 8 : PAD.left + inner - 8}
                      y={top + 15}
                      textAnchor={isHidden ? 'start' : 'end'}
                      className="graph-rank"
                    >
                      {band.name}
                    </text>
                  )}
                  {band.from > low && (
                    <text x={PAD.left - 7} y={bottom + 4} textAnchor="end" className="graph-tick">
                      {band.from}
                    </text>
                  )}
                </g>
              );
            })}
            {labels.map((key, i) => (
              <text
                key={key + i}
                x={x(key)}
                y={HEIGHT - 7}
                textAnchor={i === 0 ? 'start' : i === labels.length - 1 ? 'end' : 'middle'}
                className="graph-tick"
              >
                {dayName(key)}
              </text>
            ))}
            <path d={line} className="graph-line" />
            {points.map(
              ([key, value], i) =>
                (points.length <= MANY || i === points.length - 1) &&
                i > 0 && (
                  <circle key={key} cx={x(key)} cy={y(value)} r={i === points.length - 1 ? 6 : 4} fill={rankAt(value).color} className="graph-dot" />
                )
            )}
            {current && (
              <>
                <line x1={x(current[0])} x2={x(current[0])} y1={PAD.top} y2={HEIGHT - PAD.bottom} className="graph-hair" />
                <circle cx={x(current[0])} cy={y(current[1])} r={8} fill={rankAt(current[1]).color} className="graph-dot" />
              </>
            )}
          </svg>
        )}
      </div>
    </div>
  );
};
