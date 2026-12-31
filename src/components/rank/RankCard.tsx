import React from 'react';
import { Coins, Flame, Mountain, Shield } from 'lucide-react';
import { balanceOf, Playing } from '../../game/engine';
import { itemOf } from '../../game/items';
import { ERAS, rankAt } from '../../game/ranks';
import { lecturesTo } from '../../game/rating';
import { MOST_SHIELDS } from '../../game/streak';
import { calculateStreaks } from '../../lib/storage';
import { count } from '../dates';
import { Badge, Steps } from './Badge';

export const inLakhs = (n: number) => n.toLocaleString('en-IN');

/** The photo or the first letter of the student, in the frame from the store. */
export const Avatar: React.FC<{ name: string; photo?: string; frame?: string }> = ({ name, photo, frame }) => (
  <span className={`avatar ${frame ?? ''}`}>
    {photo ? <img src={photo} alt="" /> : <span className="avatar-letter">{(name || 'L')[0].toUpperCase()}</span>}
  </span>
);

/** How long the lectures of the open playlist are, in minutes. */
function usualMinutes({ playlists, activePlaylistId }: Playing): number {
  const lengths = (playlists.find((playlist) => playlist.id === activePlaylistId)?.videos ?? [])
    .map((video) => video.duration / 60)
    .filter((n) => n > 1);
  return lengths.length > 0 ? lengths.reduce((sum, n) => sum + n, 0) / lengths.length : 40;
}

/** The rank of the student and the way to the next one. It is on top of every tab. */
export const RankCard: React.FC<{ state: Playing }> = ({ state }) => {
  const { game, settings, dailyStats } = state;
  const { profile } = settings;
  const rank = rankAt(game.rating);
  const era = ERAS[rank.era];
  const streak = calculateStreaks(dailyStats, undefined, undefined, game.frozen);
  const title = itemOf(game.wears.title)?.name;
  const { ahead } = rank;
  const left = ahead ? ahead.step - game.rating : 0;
  return (
    <section className="rank-card card" style={{ '--rank': rank.color } as React.CSSProperties} data-testid="rank-card">
      <div className="rank-main">
        <Badge rank={rank} className="rank-emblem" key={rank.id} />
        <div className="rank-name">
          <span className="rank-who">
            <Avatar name={profile.displayName} photo={profile.avatarDataUrl} frame={game.wears.frame} />
            <b className="is-cut">{profile.displayName || 'Learner'}</b>
            {title && <span className="chip rank-title">{title}</span>}
          </span>
          <h2 data-testid="rank-name">
            {rank.title} {ahead && <Steps step={rank.step} />}
          </h2>
          <span className="rank-hindi">
            <b lang="hi">{rank.hindi}</b> {rank.about}
          </span>
          <span className={`meter is-tall ${ahead ? 'is-steps' : ''}`} aria-hidden="true">
            <span style={{ width: `${Math.max(2, rank.part * 100)}%` }} />
          </span>
          {ahead ? (
            <p>
              <b className="num" data-testid="to-next-rank">
                {left}
              </b>{' '}
              {left === 1 ? 'point' : 'points'} to <b>{ahead.stepName}</b>, about{' '}
              {count(lecturesTo(game.rating, ahead.step, usualMinutes(state)), 'lecture')}
            </p>
          ) : (
            <p>
              You walked the whole road. <b>Nothing is above GOD.</b>
            </p>
          )}
        </div>
        <div className="rank-rating">
          <small>Rating</small>
          <strong className="num" data-testid="rating">
            {inLakhs(game.rating)}
          </strong>
          <small>
            Best <span className="num">{inLakhs(game.best)}</span>
          </small>
          {ahead && ahead.rank.id !== rank.id && (
            <span className="rank-coming">
              <Badge rank={ahead.rank} isLocked isSmall />
              <small>
                Next: <b>{ahead.rank.name}</b>
                <br />
                <span className="num">{ahead.at - game.rating}</span> points
              </small>
            </span>
          )}
        </div>
      </div>
      <p className="rank-era">
        <span aria-hidden="true">{era.sign}</span> <b>{rank.era < 6 ? `Era ${rank.era + 1}: ${era.name}` : era.name}</b> {era.motto}
      </p>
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
