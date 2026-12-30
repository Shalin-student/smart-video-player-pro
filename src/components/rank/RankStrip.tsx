import React from 'react';
import { ChevronRight, Gift, ScrollText, Swords } from 'lucide-react';
import { bossName, damageTo } from '../../game/boss';
import { rankAt } from '../../game/ranks';
import type { GameState } from '../../game/types';
import '../../styles/rank-strip.css';
import type { DailyWatchStats } from '../../types/player';
import { Badge, Steps } from './Badge';

/** Rank, quests and boss in one line, for the other pages. It opens the whole page. */
export const RankStrip: React.FC<{ game: GameState; dailyStats: Record<string, DailyWatchStats>; onOpen: () => void }> = ({
  game,
  dailyStats,
  onOpen,
}) => {
  const rank = rankAt(game.rating);
  const { quests, boss } = game;
  const done = quests.list.filter((quest) => quest.done).length;
  const left = boss.hp - damageTo(boss, dailyStats);
  return (
    <button
      type="button"
      className="rank-strip card"
      onClick={onOpen}
      data-testid="rank-strip"
      style={{ '--rank': rank.color } as React.CSSProperties}
    >
      <span className="rank-strip-art">
        <Badge rank={rank} />
      </span>
      <span className="rank-strip-way">
        <span>
          <b>{rank.title}</b> <Steps step={rank.step} /> <span className="num">{game.rating.toLocaleString('en-IN')}</span>
        </span>
        <span className="meter">
          <span style={{ width: `${Math.max(2, rank.part * 100)}%` }} />
        </span>
        <small>
          {rank.nextStep - game.rating} points to {rank.nextStepName}
        </small>
      </span>
      <span className="rank-strip-chips">
        <span className={`chip ${quests.box === 'ready' ? 'is-yellow' : done === 3 ? 'is-mint' : ''}`}>
          {quests.box === 'ready' ? <Gift size={15} /> : <ScrollText size={15} />}
          {quests.box === 'ready' ? 'Open your box!' : `Quests ${done} of ${quests.list.length}`}
        </span>
        <span className={`chip ${boss.beaten ? 'is-mint' : ''}`}>
          <Swords size={15} /> {boss.beaten ? `${bossName(boss.week)} beaten` : `${bossName(boss.week)}: ${left} left`}
        </span>
      </span>
      <ChevronRight size={20} className="rank-strip-go" />
    </button>
  );
};
