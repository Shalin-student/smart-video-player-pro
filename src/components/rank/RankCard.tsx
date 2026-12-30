import React from 'react';
import { Coins, Flame, Mountain, Shield } from 'lucide-react';
import { emblemOf } from '../../game/art';
import { balanceOf, Playing } from '../../game/engine';
import { itemOf } from '../../game/items';
import { rankAt } from '../../game/ranks';
import { MOST_SHIELDS } from '../../game/streak';
import { calculateStreaks } from '../../lib/storage';
import { count } from '../dates';
import { Art } from './Art';

export const inLakhs = (n: number) => n.toLocaleString('en-IN');

/** The photo or the first letter of the student, in the frame from the store. */
export const Avatar: React.FC<{ name: string; photo?: string; frame?: string }> = ({ name, photo, frame }) => (
  <span className={`avatar ${frame ?? ''}`}>
    {photo ? <img src={photo} alt="" /> : <span className="avatar-letter">{(name || 'L')[0].toUpperCase()}</span>}
  </span>
);

/** The rank of the student and the way to the next one. It is on top of every tab. */
export const RankCard: React.FC<{ state: Playing }> = ({ state }) => {
  const { game, settings, dailyStats } = state;
  const { profile } = settings;
  const rank = rankAt(game.rating);
  const streak = calculateStreaks(dailyStats, undefined, undefined, game.frozen);
  const title = itemOf(game.wears.title)?.name;
  return (
    <section className="rank-card card" style={{ '--rank': rank.color } as React.CSSProperties} data-testid="rank-card">
      <div className="rank-main">
        <Art drawing={emblemOf(game.rating)} className="rank-emblem" />
        <div className="rank-name">
          <span className="rank-who">
            <Avatar name={profile.displayName} photo={profile.avatarDataUrl} frame={game.wears.frame} />
            <b className="is-cut">{profile.displayName || 'Learner'}</b>
            {title && <span className="chip rank-title">{title}</span>}
          </span>
          <h2 data-testid="rank-name">{rank.name}</h2>
          <span className="meter is-tall" aria-hidden="true">
            <span style={{ width: `${Math.max(2, rank.part * 100)}%` }} />
          </span>
          <p>
            <b className="num" data-testid="to-next-rank">
              {rank.next - game.rating}
            </b>{' '}
            {rank.next - game.rating === 1 ? 'point' : 'points'} to <b>{rank.nextName}</b>
          </p>
        </div>
        <div className="rank-rating">
          <small>Rating</small>
          <strong className="num" data-testid="rating">
            {inLakhs(game.rating)}
          </strong>
          <small>
            Best <span className="num">{inLakhs(game.best)}</span>
          </small>
        </div>
      </div>
      <dl className="rank-facts">
        <div>
          <dt>
            <Coins size={16} /> XP to spend
          </dt>
          <dd className="num" data-testid="balance">
            {inLakhs(balanceOf(state))}
          </dd>
        </div>
        <div>
          <dt>
            <Flame size={16} /> Streak
          </dt>
          <dd>{count(streak.current, 'day')}</dd>
        </div>
        <div>
          <dt>
            <Shield size={16} /> Shields
          </dt>
          <dd className="num" data-testid="shields">
            {game.shields} of {MOST_SHIELDS}
          </dd>
        </div>
        <div>
          <dt>
            <Mountain size={16} /> Iron Focus
          </dt>
          <dd>{count(game.iron, 'session')}</dd>
        </div>
      </dl>
    </section>
  );
};
