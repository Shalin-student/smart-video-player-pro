import React from 'react';
import { ArrowRight, Play, X } from 'lucide-react';
import { formatDurationHuman, formatTime, getVideoDisplayMeta } from '../utils/format';
import type { Cluster, Moon, MoonKind, Star, StarState } from './sky';

export const STATES: Record<StarState, string> = { dim: 'Not started', going: 'Started', done: 'Finished', earned: 'Really watched' };
export const MOONS: Record<MoonKind, [one: string, more: string]> = {
  note: ['note', 'notes'],
  cut: ['cut picture', 'cut pictures'],
  page: ['notebook page', 'notebook pages'],
  picture: ['PDF picture', 'PDF pictures'],
};
const KINDS = Object.keys(MOONS) as MoonKind[];
const MOST_BUTTONS = 5;

interface StarCardProps {
  star: Star;
  cluster: Cluster;
  /** The moon under the mouse. */
  moon: Moon | null;
  /** A chosen lecture has buttons. Under the mouse it is only a hint. */
  isPinned: boolean;
  onWatch: () => void;
  onMoon: (moon: Moon) => void;
  onClose: () => void;
}

const placeOf = (moon: Moon) => (moon.time === null ? 'Notebook' : formatTime(moon.time));

export const StarCard: React.FC<StarCardProps> = ({ star, cluster, moon, isPinned, onWatch, onMoon, onClose }) => {
  if (moon)
    return (
      <>
        <span className="star-card-moon">
          <i className={`moon is-${moon.kind}`} />
          <b>{MOONS[moon.kind][0]}</b>
          <span className="num">{placeOf(moon)}</span>
        </span>
        <strong>{moon.text}</strong>
        <small>{moon.time === null ? 'Click to open this page' : 'Click to jump to this second'}</small>
      </>
    );
  const { video, moons } = star;
  const { cleanTitle } = getVideoDisplayMeta(video.title, star.index);
  return (
    <>
      <span className="star-card-head">
        <small className="is-cut">{cluster.playlist.name}</small>
        <small>
          Lecture {star.index + 1} of {cluster.stars.length}
        </small>
      </span>
      {isPinned && (
        <button type="button" className="star-card-close" onClick={onClose} aria-label="Close">
          <X size={18} strokeWidth={2.6} />
        </button>
      )}
      <strong>{cleanTitle}</strong>
      <span className="star-card-chips">
        <span className={`chip star-state is-${star.state}`}>{STATES[star.state]}</span>
        {video.duration > 0 && <span className="chip num">{formatDurationHuman(video.duration)}</span>}
        <span className="chip num">{Math.round(star.part * 100)}%</span>
      </span>
      <span className="meter">
        <span style={{ width: `${star.part * 100}%` }} />
      </span>
      {moons.length > 0 && !isPinned && (
        <span className="star-card-counts">
          {KINDS.map((kind) => {
            const count = moons.filter((one) => one.kind === kind).length;
            return (
              count > 0 && (
                <span key={kind}>
                  <i className={`moon is-${kind}`} /> {count} {MOONS[kind][count === 1 ? 0 : 1]}
                </span>
              )
            );
          })}
        </span>
      )}
      {isPinned ? (
        <>
          <button type="button" className="btn is-yellow" onClick={onWatch} data-testid="star-watch">
            <Play size={17} fill="currentColor" /> {star.state === 'going' ? 'Go on watching' : 'Watch'}
          </button>
          {moons.length > 0 && (
            <span className="star-card-moons">
              {moons.slice(0, MOST_BUTTONS).map((one, i) => (
                <button key={i} type="button" onClick={() => onMoon(one)}>
                  <i className={`moon is-${one.kind}`} />
                  <span className="is-cut">{one.text}</span>
                  <span className="num">{placeOf(one)}</span>
                  <ArrowRight size={15} />
                </button>
              ))}
              {moons.length > MOST_BUTTONS && <small>and {moons.length - MOST_BUTTONS} more around the star</small>}
            </span>
          )}
        </>
      ) : (
        <small>Click to watch</small>
      )}
    </>
  );
};
