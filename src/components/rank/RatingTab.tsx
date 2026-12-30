import React, { useMemo, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  Clock,
  Crown,
  Flame,
  GraduationCap,
  Layers,
  LineChart,
  Medal,
  Mountain,
  NotebookPen,
  Rocket,
  ScrollText,
  Star,
  Swords,
  Target,
  Timer,
  Trophy,
  Zap,
} from 'lucide-react';
import { emblemOf, medalArt } from '../../game/art';
import { Playing, recordsOf } from '../../game/engine';
import { shelfOf } from '../../game/medals';
import { MilestoneId, milestonesOf, tierName } from '../../game/milestones';
import { rankAt, RANKS } from '../../game/ranks';
import { skillOf } from '../../game/skills';
import type { RecordKind } from '../../game/types';
import { parseLocalDateKey } from '../../lib/playlistAnalytics';
import { formatDurationHuman } from '../../utils/format';
import { count } from '../dates';
import { Art } from './Art';
import { RatingGraph } from './RatingGraph';

const MANY = 6;
const onDay = (key: string) => parseLocalDateKey(key).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

const RECORDS: [RecordKind, string, React.ReactNode, (value: number) => string][] = [
  ['stretch', 'Longest focus', <Timer key="t" size={20} />, formatDurationHuman],
  ['day', 'Biggest day', <Rocket key="r" size={20} />, formatDurationHuman],
  ['streak', 'Longest streak', <Flame key="f" size={20} />, (days) => count(days, 'day')],
  ['playlist', 'Fastest playlist', <Crown key="c" size={20} />, (days) => count(days, 'day')],
];

const ICONS: Record<MilestoneId, React.ReactNode> = {
  hours: <Clock size={20} />,
  finished: <CheckCircle2 size={20} />,
  streak: <Flame size={20} />,
  goal: <Target size={20} />,
  days: <Calendar size={20} />,
  notes: <NotebookPen size={20} />,
  cards: <Layers size={20} />,
  saved: <Zap size={20} />,
  courses: <GraduationCap size={20} />,
  quests: <ScrollText size={20} />,
  bosses: <Swords size={20} />,
  iron: <Mountain size={20} />,
};

/** How far the student has come: the graph, the ladder, records, medals, levels and milestones. */
export const RatingTab: React.FC<{ state: Playing }> = ({ state }) => {
  const { game, playlists, dailyStats } = state;
  const now = rankAt(game.rating);
  const records = recordsOf(state);
  const shelf = useMemo(() => shelfOf(game.medals, game.day), [game.medals, game.day]);
  const levels = useMemo(
    () => playlists.map((playlist) => ({ playlist, ...skillOf(playlist, dailyStats) })).sort((a, b) => b.points - a.points),
    [playlists, dailyStats]
  );
  const milestones = useMemo(() => milestonesOf(state), [state]);
  const [all, setAll] = useState(false);
  return (
    <>
      <div className="rank-two is-wide-left">
        <section className="card card-pad">
          <h2 className="card-title">
            <LineChart size={20} /> Rating
          </h2>
          <RatingGraph history={game.history} today={game.day} rating={game.rating} />
        </section>
        <section className="card card-pad">
          <h2 className="card-title">
            <Trophy size={20} /> Ladder
          </h2>
          <ol className="ladder">
            <li className={now.star > 0 ? 'is-now' : ''}>
              <Star size={22} fill="#ffe033" stroke="#0a0a0a" />
              <b>{now.star > 0 ? now.name : 'Stars ★1, ★2, ★3 …'}</b>
              <span className="num">∞</span>
            </li>
            {[...RANKS].reverse().map((rank) => (
              <li
                key={rank.name}
                className={`${game.rating >= rank.from ? 'is-reached' : ''} ${now.color === rank.color && now.star === 0 ? 'is-now' : ''}`}
                style={{ '--rank': rank.color } as React.CSSProperties}
              >
                <Art drawing={emblemOf(Math.max(1, rank.from))} />
                <b>{rank.name}</b>
                <span className="num">{rank.from}</span>
              </li>
            ))}
          </ol>
        </section>
      </div>

      <section className="card card-pad">
        <h2 className="card-title">
          <Trophy size={20} /> Personal records
        </h2>
        <div className="records">
          {RECORDS.map(([kind, name, icon, text]) => {
            const record = records[kind];
            return (
              <div key={kind} className={record ? '' : 'is-open'} data-testid={`record-${kind}`}>
                <h3>
                  {icon} {name}
                </h3>
                <strong>{record ? text(record.value) : 'Not yet'}</strong>
                <small className="is-cut">
                  {record ? `${record.name ? `${record.name}, ` : ''}${onDay(record.day)}` : 'Your first one is easy to get'}
                </small>
              </div>
            );
          })}
        </div>
      </section>

      <div className="rank-two">
        <section className="card card-pad">
          <h2 className="card-title">
            <Medal size={20} /> Monthly medals
          </h2>
          <p className="rank-about">Beat the boss of a week to win the medal of this month. More bosses make it silver, gold and diamond.</p>
          <ul className="shelf">
            {shelf.map((medal) => (
              <li key={medal.month} className={medal.tier === 0 ? 'is-open' : ''}>
                <Art drawing={medalArt(medal)} />
                <b>{medal.name}</b>
                <small>{medal.metal}</small>
              </li>
            ))}
          </ul>
        </section>
        <section className="card card-pad">
          <h2 className="card-title">
            <GraduationCap size={20} /> Levels of your playlists
          </h2>
          {levels.length === 0 && <p className="rank-about">Add a playlist, and it gets its own level.</p>}
          <ul className="levels">
            {(all ? levels : levels.slice(0, MANY)).map(({ playlist, level, points, from, next }) => (
              <li key={playlist.id} data-testid="level">
                <span className="level-number num">{level}</span>
                <div>
                  <b className="is-cut">{playlist.name}</b>
                  <span className="meter">
                    <span style={{ width: `${((points - from) / (next - from)) * 100}%` }} />
                  </span>
                </div>
                <small>
                  <span className="num">{next - points}</span> to level {level + 1}
                </small>
              </li>
            ))}
          </ul>
          {levels.length > MANY && (
            <button type="button" className="btn is-small" onClick={() => setAll(!all)}>
              {all ? 'Show fewer' : `Show all ${levels.length}`}
            </button>
          )}
        </section>
      </div>

      <section className="card card-pad">
        <h2 className="card-title">
          <Star size={20} /> Milestones without an end
        </h2>
        <div className="milestones">
          {milestones.map((milestone) => (
            <div key={milestone.id} className={`milestone is-tier-${Math.min(5, milestone.tier)}`} data-testid="milestone">
              <span className="milestone-icon">{ICONS[milestone.id]}</span>
              <div>
                <b>{milestone.title}</b>
                <span className="milestone-tier">{tierName(milestone.tier)}</span>
                <p>{milestone.about}</p>
                <span className="meter">
                  <span style={{ width: `${milestone.part * 100}%` }} />
                </span>
                <small className="num">
                  {milestone.now} of {milestone.next}
                </small>
              </div>
            </div>
          ))}
        </div>
      </section>
    </>
  );
};
