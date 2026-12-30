import React, { useState } from 'react';
import { CalendarCheck, Image as ImageIcon, ShoppingBag, Trophy, Users } from 'lucide-react';
import type { Tone } from '../../app/toasts';
import type { UpdateLibrary } from '../../app/useLibrary';
import type { Playing } from '../../game/engine';
import type { MonkMode } from '../../game/MonkMode';
import '../../styles/rank.css';
import type { PlayerAppState } from '../../types/player';
import { PageHead } from '../PageHead';
import { CardsTab } from './CardsTab';
import { FriendsTab } from './FriendsTab';
import { RankCard } from './RankCard';
import { RatingTab } from './RatingTab';
import { StoreTab } from './StoreTab';
import { TodayTab } from './TodayTab';

interface RankViewProps {
  state: PlayerAppState;
  update: UpdateLibrary;
  monk: MonkMode;
  /** Opens the lecture that comes next. With minutes: as a Monk session of this length. */
  onStudy: (monkMinutes?: number) => void;
  onOpenVideo: (playlistId: string, videoId: string) => void;
  onNotify: (text: string, tone?: Tone) => void;
  onGoHome: () => void;
  onOpenQuickMenu: () => void;
}

const TABS = [
  ['today', 'Today', CalendarCheck],
  ['rank', 'Rank', Trophy],
  ['store', 'Store', ShoppingBag],
  ['friends', 'Friends', Users],
  ['cards', 'Cards', ImageIcon],
] as const;
type Tab = (typeof TABS)[number][0];

/** Everything about rating, quests and rewards. Nothing of it ever comes over a playing lecture. */
export const RankView: React.FC<RankViewProps> = ({ state, update, monk, onStudy, onOpenVideo, onNotify, onGoHome, onOpenQuickMenu }) => {
  const [tab, setTab] = useState<Tab>('today');
  // The game starts as soon as the library is loaded
  const playing = state.game ? (state as Playing) : null;
  return (
    <div className="rank">
      <PageHead
        title="Rank and quests"
        about="Points come only from lectures that you really watch"
        onGoHome={onGoHome}
        onOpenQuickMenu={onOpenQuickMenu}
      />
      {playing && (
        <div className="page-body">
          <div className="segment is-full rank-tabs" role="tablist" aria-label="Rank and quests">
            {TABS.map(([id, label, Icon]) => (
              <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`rank-tab-${id}`} onClick={() => setTab(id)}>
                <Icon size={16} /> <span>{label}</span>
              </button>
            ))}
          </div>
          {(tab === 'today' || tab === 'rank') && <RankCard state={playing} />}
          {tab === 'today' && <TodayTab state={playing} update={update} monk={monk} onStudy={onStudy} onOpenVideo={onOpenVideo} />}
          {tab === 'rank' && <RatingTab state={playing} />}
          {tab === 'store' && <StoreTab state={playing} update={update} />}
          {tab === 'friends' && <FriendsTab state={playing} update={update} onNotify={onNotify} />}
          {tab === 'cards' && <CardsTab state={playing} onNotify={onNotify} />}
        </div>
      )}
    </div>
  );
};
