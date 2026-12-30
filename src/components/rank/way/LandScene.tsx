import React, { useEffect, useRef, useState } from 'react';
import { Check, Lock } from 'lucide-react';
import { ERAS, RankNow } from '../../../game/ranks';
import { Land, partOfRoad, pathOf, shapeOf, Stop } from '../../../game/way';
import { parseLocalDateKey } from '../../../lib/playlistAnalytics';
import { Confetti } from '../../../app/toasts';
import { Badge, Steps } from '../Badge';
import { Gate } from './gates';
import { edgeOf, SCENES } from './scenes';
import { Walker } from './Walker';

const inLakhs = (n: number) => n.toLocaleString('en-IN');
const onDay = (key: string) => parseLocalDateKey(key).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

/** From this width on, one drawn thing stands beside every rank. */
const WITH_THINGS = 900;

/** A stone at the side of the road, as on every road in India: where it is, and how far it is. */
const Stone: React.FC<{ stop: Stop }> = ({ stop: { rank, isReached, day, left } }) => (
  <span className="stone">
    <b className="num">{inLakhs(rank.from)}</b>
    <small>
      {!isReached ? (
        <>
          <span className="num">{inLakhs(left)}</span> to go
        </>
      ) : day ? (
        onDay(day)
      ) : (
        <Check size={14} aria-label="Reached" />
      )}
    </small>
  </span>
);

interface LandSceneProps {
  land: Land;
  now: RankNow;
  rating: number;
  /** The next land is open too, so the road goes on. */
  isPassed: boolean;
  width: number;
  isStill: boolean;
  /** Places above this rating are new: they get their colours while the student looks. */
  seen: number;
  onSeen: (from: number) => void;
}

const COLOUR_AFTER_MS = 650;

/** The number of the places that just got their colours. Each one waits until it can be seen. */
function useNewColours(
  places: React.RefObject<(HTMLLIElement | null)[]>,
  stops: Stop[],
  seen: number,
  isStill: boolean,
  onSeen: (from: number) => void
) {
  const isNew = ({ isReached, rank }: Stop) => isReached && rank.from > seen;
  const [shown, setShown] = useState<string[]>([]);
  const waiting = stops.filter((stop) => isNew(stop) && !shown.includes(stop.rank.id)).map(({ rank }) => rank.id);
  const key = waiting.join();
  useEffect(() => {
    if (!key) return;
    const timers: number[] = [];
    const watcher = new IntersectionObserver(
      (entries) => {
        for (const { isIntersecting, target } of entries) {
          if (!isIntersecting) continue;
          watcher.unobserve(target);
          const { rank } = stops[places.current.indexOf(target as HTMLLIElement)];
          const show = () => {
            setShown((ids) => [...ids, rank.id]);
            onSeen(rank.from);
          };
          timers.push(window.setTimeout(show, isStill ? 0 : COLOUR_AFTER_MS));
        }
      },
      { threshold: 0.75 }
    );
    stops.forEach(({ rank }, i) => key.split(',').includes(rank.id) && watcher.observe(places.current[i]!));
    return () => {
      watcher.disconnect();
      timers.forEach((timer) => window.clearTimeout(timer));
    };
    // The places are the same as long as nobody gets a new rank
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, isStill]);
  return { waiting, shown };
}

/** One era as a drawn land. What the student has not reached is still a drawing without colours. */
export const LandScene: React.FC<LandSceneProps> = ({ land, now, rating, isPassed, width, isStill, seen, onSeen }) => {
  const { era, stops } = land;
  const nowAt = stops.findIndex(({ isNow }) => isNow);
  const shape = shapeOf(width, nowAt, now.id === 'god');
  const scene = SCENES[era];
  const lit = useRef<SVGPathElement>(null);
  // A look into the future: a rank that waits shows its colours while somebody points at it
  const [looked, setLooked] = useState(-1);
  const places = useRef<(HTMLLIElement | null)[]>([]);
  const { waiting, shown } = useNewColours(places, stops, seen, isStill, onSeen);
  const isAwake = (i: number) => stops[i].isReached && !waiting.includes(stops[i].rank.id);
  const hasColour = (i: number) => isAwake(i) || looked === i;
  const isOpen = isAwake(0);
  const k = shape.isTiny ? 0.52 : shape.isNarrow ? 0.62 : 0.96;
  const { name, motto, sign } = ERAS[era];
  const isRoadDone = (i: number) => (i < 3 ? isAwake(i) : isPassed && isAwake(2));
  return (
    <section
      className={`land ${isOpen ? 'is-open' : ''} ${shape.isNarrow ? 'is-narrow' : ''} ${shape.isTiny ? 'is-tiny' : ''}`}
      style={{ height: shape.height, '--sky-ink': isOpen ? scene.ink : 'var(--ink)' } as React.CSSProperties}
      aria-label={name}
      data-testid={`land-${era}`}
    >
      <svg className="land-picture" width={shape.width} height={shape.height} aria-hidden="true">
        <g className={isOpen ? '' : 'is-plain'}>
          <rect className="n" width={shape.width} height={shape.height} fill={scene.sky} />
          {scene.far(shape, shape.isTiny ? 0.46 : shape.isNarrow ? 0.56 : 1)}
        </g>
        {shape.grounds.map((y, i) => {
          const Near = scene.near[i];
          const place = shape.places[i];
          return (
            <g key={y} className={hasColour(i) ? '' : 'is-plain'}>
              <path className="ground" d={`${edgeOf(scene.edge, shape, y, i)}V${shape.height + 9}H-6z`} fill={stops[i].rank.color} />
              {width >= WITH_THINGS && <Near x={place.isLeft ? width - width * 0.115 : width * 0.115} y={place.y + 66} />}
            </g>
          );
        })}
        <g className={isOpen ? '' : 'is-plain'} transform={`translate(${shape.gate.x} ${shape.gate.y + 9}) scale(${k})`}>
          <Gate era={era} isOpen={isOpen} id={`gate-${era}`} />
        </g>
        {shape.roads.map((road, i) => (
          <g key={i} className="road">
            <path className="road-edge" d={pathOf(road)} />
            <path className="road-top" d={pathOf(road)} />
            {isRoadDone(i) && <path className="road-lit" d={pathOf(road)} />}
            {!isRoadDone(i) && i === nowAt + 1 && nowAt >= 0 && <path className="road-lit is-growing" ref={lit} d={pathOf(road)} pathLength={1} />}
            <path className="road-line" d={pathOf(road)} />
          </g>
        ))}
      </svg>
      <header>
        <span className="land-era">
          <span aria-hidden="true">{sign}</span> {era < 6 ? `Era ${era + 1}` : 'And then'}
        </span>
        <h3>{name}</h3>
        <p>{motto}</p>
      </header>
      <ol>
        {stops.map((stop, i) => {
          const { rank, isReached, isNow } = stop;
          const place = shape.places[i];
          return (
            <li
              key={rank.id}
              ref={(element) => {
                places.current[i] = element;
              }}
              className={`stop ${place.isLeft ? 'is-left' : 'is-right'} ${hasColour(i) ? 'has-colour' : ''} ${isReached ? 'is-reached' : ''} ${isNow ? 'is-now' : ''} ${shown.includes(rank.id) ? 'is-new' : ''}`}
              style={
                {
                  top: place.top,
                  height: place.height,
                  '--badge': `${shape.size}px`,
                  '--side': `${place.isLeft ? place.x : width - place.x}px`,
                  '--rank': rank.color,
                } as React.CSSProperties
              }
              data-testid={`stop-${rank.id}`}
              aria-current={isNow ? 'step' : undefined}
              onPointerEnter={() => setLooked(i)}
              onPointerLeave={() => setLooked(-1)}
            >
              <span className="stop-badge">
                <Badge rank={rank} isLocked={!isAwake(i)} />
                {shown.includes(rank.id) && !isStill && <Confetti burst={1} />}
              </span>
              <div className="stop-text">
                <h4>
                  {isNow ? now.title : rank.name} <b lang="hi">{rank.hindi}</b>
                </h4>
                {isNow && (
                  <span className="stop-here">
                    You are here <Steps step={now.step} />
                  </span>
                )}
                <p className="stop-about">
                  {!isReached && <Lock size={13} aria-label="Not yet" />} {rank.about}
                  {rank.starEvery && (
                    <span className="stop-star">
                      ★ every {rank.starEvery}
                      {rank.id === 'god' ? ', for ever' : ' points'}
                    </span>
                  )}
                </p>
                <p className="stop-saying">{rank.saying}</p>
              </div>
              <Stone stop={stop} />
            </li>
          );
        })}
      </ol>
      {nowAt >= 0 && (
        <Walker
          shape={shape}
          nr={nowAt + 1}
          part={partOfRoad(rating)}
          lit={lit}
          rating={rating}
          goal={now.nextName}
          left={now.next - rating}
          isStill={isStill}
        />
      )}
    </section>
  );
};
