import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, ChevronsUp, Crown, Flame, Hand, Medal, ScrollText, Shield, Sparkles, Star, Swords, Timer, Trophy, X } from 'lucide-react';
import { Badge, Steps } from '../components/rank/Badge';
import { ERAS, rankAt, RANKS } from '../game/ranks';
import type { News, NewsKind } from '../game/types';
import '../styles/cheers.css';
import { useTopLayer } from './BreakMessage';
import { Confetti } from './toasts';

interface CheersProps {
  news: News[];
  rating: number;
  /** A lecture plays, or a window is open: everything waits. */
  isQuiet: boolean;
  onRead: (until: number) => void;
  /** Without it there is no button: the page is open already. */
  onOpenRank?: (isNewRank: boolean) => void;
}

/** The most important one is the headline. */
const ORDER: NewsKind[] = ['rank', 'medal', 'boss', 'record', 'step', 'monk', 'shield', 'welcome', 'gain', 'quest', 'milestone', 'level', 'loss'];
const BIG = new Set<NewsKind>(['rank', 'medal', 'boss', 'record']);
/** Small news about the rank show its badge instead of a sign. */
const WITH_BADGE = new Set<NewsKind>(['step', 'welcome']);
const SHOWN_MS = 7000;
const RANK_MS = 11_000;
const WAIT_MS = 500;
const READ_MS = 1500;
const MOST_LINES = 4;

const ICONS: Record<NewsKind, React.ReactNode> = {
  rank: <Crown size={26} />,
  step: <ChevronsUp size={26} />,
  medal: <Medal size={26} />,
  boss: <Swords size={26} />,
  record: <Trophy size={26} />,
  monk: <Timer size={26} />,
  shield: <Shield size={26} />,
  welcome: <Sparkles size={26} />,
  gain: <CheckCircle2 size={26} />,
  quest: <ScrollText size={26} />,
  milestone: <Star size={26} />,
  level: <Flame size={26} />,
  loss: <Hand size={26} />,
};
const HEADLINES: Partial<Record<NewsKind, string>> = {
  rank: 'New rank',
  step: 'One step higher',
  record: 'New record',
  medal: 'New medal',
  gain: 'Lecture finished',
  milestone: 'Milestone',
};

const useNumber = (goal: number, ms = 900): number => {
  const [value, setValue] = useState(0);
  useEffect(() => {
    const start = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      const part = Math.min(1, (now - start) / ms);
      setValue(Math.round(goal * (1 - (1 - part) ** 3)));
      if (part < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [goal, ms]);
  return value;
};

function useHiddenPage(): boolean {
  const [isHidden, setHidden] = useState(document.hidden);
  useEffect(() => {
    const look = () => setHidden(document.hidden);
    document.addEventListener('visibilitychange', look);
    return () => document.removeEventListener('visibilitychange', look);
  }, []);
  return isHidden;
}

/** Everything that was won since the last time, on one card. It waits until nothing plays and somebody looks. */
export const Cheers: React.FC<CheersProps> = ({ news, rating, isQuiet, onRead, onOpenRank }) => {
  const [shown, setShown] = useState<News[] | null>(null);
  const latest = useRef(news);
  latest.current = news;
  const isHidden = useHiddenPage();
  const isWaiting = news.length > 0 && !isQuiet && !isHidden && shown === null;
  useEffect(() => {
    if (!isWaiting) return;
    const timer = window.setTimeout(() => setShown(latest.current), WAIT_MS);
    return () => window.clearTimeout(timer);
  }, [isWaiting]);
  const host = useTopLayer();
  if (!shown) return null;
  const close = (wasSeen: boolean) => {
    setShown(null);
    if (wasSeen) onRead(shown[shown.length - 1].id);
  };
  return createPortal(
    <Card key={shown[0].id} news={shown} rating={rating} isQuiet={isQuiet} isHidden={isHidden} onClose={close} onOpenRank={onOpenRank} />,
    host
  );
};

interface CardProps extends Omit<CheersProps, 'onRead'> {
  isHidden: boolean;
  onClose: (wasSeen: boolean) => void;
}

const Card: React.FC<CardProps> = ({ news, rating, isQuiet, isHidden, onClose, onOpenRank }) => {
  const [isHeld, setHeld] = useState(false);
  const close = useRef(onClose);
  close.current = onClose;
  const [since] = useState(() => performance.now());
  // A lecture starts: the card goes away at once. When there was no time to read it, it comes again later
  useEffect(() => {
    if (isQuiet) close.current(performance.now() - since > READ_MS);
  }, [isQuiet, since]);
  useEffect(() => {
    if (isHeld || isHidden) return;
    const timer = window.setTimeout(() => close.current(true), news.some(({ kind }) => kind === 'rank') ? RANK_MS : SHOWN_MS);
    return () => window.clearTimeout(timer);
  }, [isHeld, isHidden, news]);

  // Of two new ranks at once, the last one is the news
  const latest = news.filter(({ kind }) => kind === 'rank' || kind === 'step').pop();
  const sorted = news
    .filter((item) => (item.kind !== 'rank' && item.kind !== 'step') || item === latest)
    .sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
  const [head, ...rest] = sorted;
  const rank = rankAt(rating);
  const isNewRank = head.kind === 'rank' || head.kind === 'step';
  // Not with every star of a rank that has stars
  const isNewEra = RANKS.find(({ era }) => era === rank.era)?.id === rank.id && rank.star <= 1;
  const gained = news.reduce((sum, item) => sum + (item.rating ?? 0), 0);
  const xp = news.reduce((sum, item) => sum + (item.xp ?? 0), 0);
  const ratingNow = useNumber(Math.abs(gained));
  const xpNow = useNumber(xp);
  return (
    <div
      className={`cheers ${BIG.has(head.kind) ? 'is-big' : ''}`}
      role="status"
      data-testid="cheers"
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
    >
      {BIG.has(head.kind) && <Confetti burst={head.id} />}
      <div className={`cheers-head ${head.kind === 'rank' ? 'is-rank' : ''}`} style={{ '--rank': rank.color } as React.CSSProperties}>
        {head.kind === 'rank' ? (
          <span className="cheers-badge">
            <Badge rank={rank} />
          </span>
        ) : (
          <span className={`cheers-icon is-${head.kind}`}>{WITH_BADGE.has(head.kind) ? <Badge rank={rank} isSmall /> : ICONS[head.kind]}</span>
        )}
        <div>
          {HEADLINES[head.kind] && <small>{HEADLINES[head.kind]}</small>}
          <strong>
            {head.title} {head.kind === 'step' && <Steps step={rank.step} />}
          </strong>
          {head.kind === 'rank' && (
            <b className="cheers-hindi" lang="hi">
              {rank.hindi}
            </b>
          )}
          {head.text && <p>{head.text}</p>}
          {head.kind === 'rank' && isNewEra && (
            <p className="cheers-era">
              {ERAS[rank.era].sign} A new era begins: <b>{ERAS[rank.era].name}</b>. {ERAS[rank.era].motto}
            </p>
          )}
        </div>
        <button type="button" className="btn is-icon is-small" onClick={() => onClose(true)} aria-label="Close">
          <X size={17} />
        </button>
      </div>
      {(gained !== 0 || xp > 0) && (
        <div className="cheers-sums">
          {gained !== 0 && (
            <span className="is-rating">
              <b className="num">
                {gained > 0 ? '+' : '−'}
                {ratingNow}
              </b>
              rating, now <span className="num">{rating.toLocaleString('en-IN')}</span>
            </span>
          )}
          {xp > 0 && (
            <span className="is-xp">
              <b className="num">+{xpNow.toLocaleString('en-IN')}</b> XP
            </span>
          )}
        </div>
      )}
      {rest.length > 0 && (
        <ul>
          {rest.slice(0, MOST_LINES).map((item) => (
            <li key={item.id}>
              <span className="is-cut">{item.kind === 'quest' && item.text && item.xp ? item.text : item.title}</span>
              {item.xp ? <span className="num">+{item.xp.toLocaleString('en-IN')}</span> : null}
            </li>
          ))}
          {rest.length > MOST_LINES && <li>and {rest.length - MOST_LINES} more</li>}
        </ul>
      )}
      {onOpenRank && (
        <button
          type="button"
          className="btn is-small is-ink"
          onClick={() => {
            onClose(true);
            onOpenRank(isNewRank);
          }}
        >
          <Trophy size={15} /> {isNewRank ? 'See my place on the way' : 'My rank'}
        </button>
      )}
    </div>
  );
};
