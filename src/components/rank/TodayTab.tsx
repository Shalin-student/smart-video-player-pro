import React, { useState } from 'react';
import {
  BookOpenCheck,
  Check,
  Clock,
  Flag,
  Ghost as GhostIcon,
  Layers,
  ListVideo,
  Mountain,
  NotebookPen,
  Play,
  ScrollText,
  ShieldCheck,
  Sunrise,
  Swords,
  Zap,
} from 'lucide-react';
import { Confetti } from '../../app/toasts';
import type { UpdateLibrary } from '../../app/useLibrary';
import { bossArt, medalArt } from '../../game/art';
import { bossName, damageTo } from '../../game/boss';
import { daysBetween, monthOf } from '../../game/calendar';
import { openBox, Playing } from '../../game/engine';
import { ghostsOf, raceText } from '../../game/ghost';
import { medalOf } from '../../game/medals';
import { MONK_MINUTES, MonkMode, useMonk } from '../../game/MonkMode';
import { boxOf, minutesOf, nextLecture, questProgress, questText } from '../../game/quests';
import type { QuestKind } from '../../game/types';
import { COMBO_ENDS_MS, comboNow, multiplierOf, toNextStep } from '../../game/xp';
import { count } from '../dates';
import { Art } from './Art';
import { inLakhs } from './RankCard';
import { useNow } from './useNow';

interface TodayTabProps {
  state: Playing;
  update: UpdateLibrary;
  monk: MonkMode;
  onStudy: (monkMinutes?: number) => void;
  onOpenVideo: (playlistId: string, videoId: string) => void;
}

const inHours = (minutes: number) => {
  const whole = Math.floor(minutes);
  return whole < 60 ? `${whole} min` : `${Math.floor(whole / 60)} h ${whole % 60} min`;
};

export const TodayTab: React.FC<TodayTabProps> = (props) => {
  const now = useNow(15_000);
  return (
    <div className="rank-two">
      <Quests {...props} now={now} />
      <Boss {...props} now={now} />
      <Race {...props} now={now} />
      <Focus {...props} now={now} />
    </div>
  );
};

type PartProps = TodayTabProps & { now: Date };

/* ---------- Quests ---------- */

const QUEST_ICONS: Record<QuestKind, React.ReactNode> = {
  lecture: <Play size={18} />,
  lectures: <ListVideo size={18} />,
  minutes: <Clock size={18} />,
  notes: <NotebookPen size={18} />,
  reviews: <Layers size={18} />,
  early: <Sunrise size={18} />,
  ghost: <GhostIcon size={18} />,
  combo: <Zap size={18} />,
  monk: <Mountain size={18} />,
};

const Quests: React.FC<PartProps> = ({ state, update, now, onOpenVideo }) => {
  const { quests, day, me } = state.game;
  const [burst, setBurst] = useState(0);
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const done = quests.list.filter((quest) => quest.done).length;
  return (
    <section className="card card-pad quests" data-testid="quests">
      <div className="card-bar">
        <h2 className="card-title">
          <ScrollText size={20} /> Today’s quests
        </h2>
        <span className="chip">New ones in {inHours((midnight.getTime() - now.getTime()) / 60_000)}</span>
      </div>
      <ul className="quest-list">
        {quests.list.map((quest) => {
          const progress = questProgress(quest, state, day);
          const owner =
            quest.videoId && !quest.done && state.playlists.find((playlist) => playlist.videos.some((video) => video.id === quest.videoId));
          return (
            <li key={quest.kind + (quest.videoId ?? '')} className={quest.done ? 'is-done' : ''} data-testid="quest">
              <span className="quest-icon">{quest.done ? <Check size={20} strokeWidth={3.5} /> : QUEST_ICONS[quest.kind]}</span>
              <div>
                <b>{questText(quest)}</b>
                <span className="meter">
                  <span style={{ width: `${(progress / quest.goal) * 100}%` }} />
                </span>
              </div>
              {owner ? (
                <button type="button" className="btn is-small is-yellow" onClick={() => onOpenVideo(owner.id, quest.videoId!)}>
                  <Play size={14} fill="currentColor" /> Go
                </button>
              ) : (
                <span className="quest-step num">
                  {Math.floor(progress)}/{quest.goal}
                </span>
              )}
              <span className="quest-xp num">+{quest.xp} XP</span>
            </li>
          );
        })}
      </ul>
      <button
        type="button"
        className={`quest-box ${quests.box ? `is-${quests.box}` : ''}`}
        disabled={quests.box !== 'ready'}
        data-testid="quest-box"
        onClick={() => {
          update((s) => openBox(s, new Date()));
          setBurst((n) => n + 1);
        }}
      >
        <Confetti burst={burst} />
        <GiftBox isOpen={quests.box === 'open'} />
        <span>
          <b>
            {quests.box === 'open'
              ? `+${inLakhs(boxOf(day, me))} XP were in the box`
              : quests.box === 'ready'
                ? 'Open your surprise box!'
                : 'Surprise box'}
          </b>
          <small>
            {quests.box === 'open'
              ? 'A new one waits tomorrow.'
              : quests.box === 'ready'
                ? 'Somewhere between 200 and 1,000 XP.'
                : `${count(3 - done, 'quest')} to go. Inside: 200 to 1,000 XP.`}
          </small>
        </span>
      </button>
    </section>
  );
};

const GiftBox: React.FC<{ isOpen: boolean }> = ({ isOpen }) => (
  <svg viewBox="0 0 72 72" className="gift" aria-hidden="true" stroke="#0a0a0a" strokeWidth="4" strokeLinejoin="round">
    {isOpen && <path d="M36 4l4 11 11-3-5 10 10 6-12 3 1 12-9-7-9 7 1-12-12-3 10-6-5-10 11 3z" fill="#ffe033" strokeWidth="3" />}
    <path d="M12 34h48v32H12z" fill="#ffa8c5" />
    <path d="M30 34h12v32H30z" fill="#ffe033" />
    <g className="gift-lid" transform={isOpen ? 'rotate(-24 8 30) translate(-6 -2)' : undefined}>
      <path d="M36 21C28 5 14 9 18 18c2 4 10 4 18 3 8 1 16 1 18-3 4-9-10-13-18 3z" fill="#ffe033" />
      <path d="M8 21h56v14H8z" fill="#ff8ab3" />
      <path d="M29 21h14v14H29z" fill="#ffe033" />
    </g>
  </svg>
);

/* ---------- Boss of the week ---------- */

const Boss: React.FC<PartProps> = ({ state, onStudy }) => {
  const { boss, day, medals } = state.game;
  const hit = damageTo(boss, state.dailyStats);
  const left = boss.hp - hit;
  const days = 7 - daysBetween(boss.week, day);
  const month = monthOf(day);
  const won = medals[month] ?? 0;
  const next = medalOf(month, Math.min(4, won + (boss.beaten ? 0 : 1)));
  return (
    <section className={`card card-pad boss ${boss.beaten ? 'is-beaten' : ''}`} data-testid="boss">
      <div className="card-bar">
        <h2 className="card-title">
          <Swords size={20} /> Boss of the week
        </h2>
        <span className="chip">{days === 1 ? 'Last day' : `${days} days left`}</span>
      </div>
      <div className="boss-stage">
        <Art drawing={bossArt(boss.week, boss.beaten ? 'beaten' : left < boss.hp * 0.4 ? 'hurt' : 'fine')} className="boss-art" />
        <div className="boss-side">
          <h3 data-testid="boss-name">{bossName(boss.week)}</h3>
          <span className="boss-hp" role="img" aria-label={`${left} of ${boss.hp} life points left`}>
            <span style={{ width: `${(left / boss.hp) * 100}%` }} />
            <b className="num">
              {left} / {boss.hp}
            </b>
          </span>
          <p>
            {boss.beaten
              ? 'You beat it! The next one comes on Monday.'
              : `Every honest minute is one hit, a finished lecture is ten more. ${inHours(left)} will do it.`}
          </p>
          {!boss.beaten && (
            <button type="button" className="btn is-yellow" onClick={() => onStudy()}>
              <Swords size={16} /> Attack: study now
            </button>
          )}
        </div>
      </div>
      <div className="boss-prizes">
        <span>
          <ShieldCheck size={26} />
          <span>
            <b>{boss.beaten ? 'Shield won' : 'Win a shield'}</b>
            <small>It saves your streak on a day off</small>
          </span>
        </span>
        <span>
          <Art drawing={medalArt(next)} className="boss-medal" />
          <span>
            <b>
              {next.name}: {next.metal}
            </b>
            <small>{boss.beaten ? `${count(won, 'boss', 'bosses')} beaten this month` : 'Only this month, then never again'}</small>
          </span>
        </span>
      </div>
    </section>
  );
};

/* ---------- Race against old days ---------- */

const Race: React.FC<PartProps> = ({ state, now, onStudy }) => {
  const { dailyStats, game } = state;
  const mine = minutesOf(dailyStats[game.day]);
  const ghosts = ghostsOf(dailyStats, game.day, now);
  const lecture = nextLecture(state);
  const next = lecture && lecture.duration > 0 ? { title: lecture.title, minutes: (lecture.duration - lecture.lastPosition) / 60 } : null;
  const longest = Math.max(mine, ...ghosts.map((ghost) => ghost.total), 30) * 1.04;
  const place = (minutes: number) => `${(minutes / longest) * 100}%`;
  // The nearest one that is still ahead is the one to beat
  const rival = [...ghosts].sort((a, b) => a.total - b.total).find((ghost) => ghost.total >= mine) ?? ghosts[ghosts.length - 1];
  return (
    <section className="card card-pad race" data-testid="race">
      <div className="card-bar">
        <h2 className="card-title">
          <GhostIcon size={20} /> Ghost race
        </h2>
        <span className="chip">You against yourself</span>
      </div>
      {rival ? (
        <>
          <p className="race-text" data-testid="race-text">
            {raceText(mine, rival, next)}
          </p>
          <div className="race-lanes">
            <div className="race-lane is-me">
              <b>You</b>
              <span className="race-track">
                <span className="race-run" style={{ width: place(mine) }} />
                <span className="race-runner" style={{ left: place(mine) }}>
                  <Zap size={15} fill="currentColor" />
                </span>
              </span>
              <span className="num">{inHours(mine)}</span>
            </div>
            {ghosts.map((ghost) => (
              <div key={ghost.kind} className="race-lane">
                <b>{ghost.kind === 'best' ? 'Best day' : 'Yesterday'}</b>
                <span className="race-track">
                  <span className="race-run" style={{ width: place(ghost.now ?? ghost.total) }} />
                  <span className="race-runner" style={{ left: place(ghost.now ?? ghost.total) }}>
                    <GhostIcon size={15} />
                  </span>
                  <span className="race-goal" style={{ left: place(ghost.total) }}>
                    <Flag size={14} fill="currentColor" />
                  </span>
                </span>
                <span className="num">{inHours(ghost.total)}</span>
              </div>
            ))}
          </div>
          <button type="button" className="btn is-small" onClick={() => onStudy()}>
            <Play size={14} fill="currentColor" /> Study and catch up
          </button>
        </>
      ) : (
        <div className="empty">
          <strong>No ghost yet</strong>
          <p>Study today. Tomorrow you race against this day.</p>
        </div>
      )}
    </section>
  );
};

/* ---------- Focus: combo, honest time, Monk Mode ---------- */

const STEPS = [
  [0, 1],
  [2, 1.5],
  [4, 2],
  [6, 3],
] as const;

const Focus: React.FC<PartProps> = ({ state, monk, now, onStudy }) => {
  const day = state.dailyStats[state.game.day];
  const honest = day?.honest;
  const combo = comboNow(honest, now.getTime());
  const times = multiplierOf(combo);
  const step = toNextStep(combo);
  const left = combo > 0 && honest ? Math.ceil((COMBO_ENDS_MS - (now.getTime() - honest.at)) / 60_000) : 0;
  const integrity = day && honest && day.seconds > 60 ? Math.min(100, Math.round((honest.focus / day.seconds) * 100)) : null;
  const on = useMonk(monk, (m) => m.on);
  return (
    <section className="card card-pad focus" data-testid="focus">
      <h2 className="card-title">
        <Zap size={20} /> Focus
      </h2>
      <div className="combo">
        <div className="combo-steps" role="img" aria-label={`Combo ${times}×`}>
          {STEPS.map(([blocks, value]) => (
            <span key={value} className={`${combo >= blocks ? 'is-reached' : ''} ${times === value ? 'is-now' : ''}`}>
              <b className="num">{value}×</b>
            </span>
          ))}
        </div>
        <p data-testid="combo-text">
          {combo === 0
            ? 'Study 25 minutes, or finish a lecture, and your combo starts. It multiplies all points.'
            : `${count(combo, 'block')} in a row: all points count ${times}×. ${step ? `${step.blocks} more for ${step.times}×. ` : ''}It stays for ${left} minutes without study.`}
        </p>
      </div>
      <div className="integrity">
        <span
          className="integrity-ring"
          style={{ '--part': `${(integrity ?? 0) * 3.6}deg` } as React.CSSProperties}
          role="img"
          aria-label={integrity === null ? 'No honest time yet' : `Focus integrity ${integrity}%`}
        >
          <b className="num">{integrity === null ? '–' : `${integrity}%`}</b>
        </span>
        <span>
          <b>Focus integrity</b>
          <small>
            {integrity === null
              ? 'How much of today’s playing time was real watching.'
              : `${inHours(honest!.focus / 60)} of ${inHours(day.seconds / 60)} were real watching. Jumping ahead, another tab or an empty chair do not count.`}
          </small>
        </span>
      </div>
      <div className="monk-start">
        <span>
          <b>
            <Mountain size={17} /> Monk Mode
          </b>
          <small>{on ? 'It is on. Go to your lecture.' : 'No messages, no lists, only the lecture. A pure session gives double points.'}</small>
        </span>
        <div>
          {MONK_MINUTES.map((minutes) => (
            <button key={minutes} type="button" className="btn is-small is-mint" data-testid={`monk-${minutes}`} onClick={() => onStudy(minutes)}>
              {minutes} min
            </button>
          ))}
          {on && (
            <button type="button" className="btn is-small" onClick={monk.stop}>
              Stop
            </button>
          )}
        </div>
      </div>
      <p className="focus-note">
        <BookOpenCheck size={16} /> Today: <b className="num">{honest?.lectures ?? 0}</b> finished, <b className="num">{honest?.notes ?? 0}</b> notes,{' '}
        <b className="num">{honest?.reviews ?? 0}</b> cards.
      </p>
    </section>
  );
};
