import React, { useState } from 'react';
import { Check, Coins, Lock, Shield } from 'lucide-react';
import type { UpdateLibrary } from '../../app/useLibrary';
import { balanceOf, Playing } from '../../game/engine';
import { isOnSale, Item, ITEMS, PaletteColors } from '../../game/items';
import { partyOf } from '../../game/parties';
import { buy, wear, whyNot } from '../../game/shop';
import { MOST_SHIELDS } from '../../game/streak';
import '../../styles/store.css';
import { PartySignIcon } from './PartySignIcon';
import { Avatar, inLakhs } from './RankCard';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const GROUPS: [Item['kind'], string, string][] = [
  ['shield', 'Shields', 'They save your streak on a sick day or an exam day.'],
  ['palette', 'Colours', 'New colours for the whole app. Some are only sold in one month of the year.'],
  ['party', 'Parties', 'What flies over the screen when you finish a lecture.'],
  ['frame', 'Frames', 'For your photo, here and on your cards.'],
  ['title', 'Titles', 'They stand beside your name.'],
];

/** Things that can only be earned. Nothing here costs money. */
export const StoreTab: React.FC<{ state: Playing; update: UpdateLibrary }> = ({ state, update }) => {
  const { game, settings } = state;
  const balance = balanceOf(state);
  const month = Number(game.day.slice(5, 7));
  // Those of other months stay a secret, only the next one can be seen
  const isShown = (item: Item) => item.month === undefined || item.month === month || item.month === (month % 12) + 1 || game.owned.includes(item.id);
  const nextOne = ITEMS.filter(
    (item) => item.kind !== 'shield' && !game.owned.includes(item.id) && isOnSale(item, game.day) && item.price > balance
  ).sort((a, b) => a.price - b.price)[0];
  return (
    <>
      <section className="card card-pad store-head">
        <Coins size={30} />
        <div>
          <strong className="num" data-testid="store-balance">
            {inLakhs(balance)} XP
          </strong>
          <p>
            {nextOne ? `${nextOne.name} is next: ${inLakhs(nextOne.price - balance)} XP to go.` : 'You can buy everything here.'} Your rating stays
            when you spend XP.
          </p>
        </div>
      </section>
      {GROUPS.map(([kind, name, about]) => (
        <section key={kind} className="store-group">
          <h2>{name}</h2>
          <p>{about}</p>
          <div className="store-items">
            {ITEMS.filter((item) => item.kind === kind && isShown(item)).map((item) => (
              <StoreItem
                key={item.id}
                item={item}
                state={state}
                balance={balance}
                isDark={settings.theme !== 'neobrutalism'}
                onBuy={() => update((s) => buy(s, item.id, new Date()))}
                onWear={(id) => update((s) => wear(s, item.kind as Exclude<Item['kind'], 'shield'>, id))}
              />
            ))}
          </div>
        </section>
      ))}
    </>
  );
};

interface StoreItemProps {
  item: Item;
  state: Playing;
  balance: number;
  isDark: boolean;
  onBuy: () => void;
  onWear: (id: string | null) => void;
}

const StoreItem: React.FC<StoreItemProps> = ({ item, state, balance, isDark, onBuy, onWear }) => {
  const { game, settings } = state;
  /** XP are hard to earn: buying asks once more, on the same button. */
  const [sure, setSure] = useState(false);
  const refusal = whyNot(state, item.id);
  const isWorn = item.kind !== 'shield' && game.wears[item.kind] === item.id;
  return (
    <article className={`store-item ${refusal === 'season' ? 'is-locked' : ''} ${isWorn ? 'is-worn' : ''}`} data-testid={`item-${item.id}`}>
      <div className="store-show">
        {item.colors && <PaletteShow colors={item.colors} />}
        {item.kind === 'shield' && (
          <span className="store-shields">
            {Array.from({ length: MOST_SHIELDS }, (_, i) => (
              <Shield key={i} size={30} strokeWidth={2.4} fill={i < game.shields ? '#7dd3fc' : 'none'} />
            ))}
          </span>
        )}
        {item.kind === 'party' && <PartyShow id={item.id} />}
        {item.kind === 'frame' && <Avatar name={settings.profile.displayName} photo={settings.profile.avatarDataUrl} frame={item.id} />}
        {item.kind === 'title' && <span className="chip rank-title">{item.name}</span>}
        {item.month !== undefined && (
          <span className="store-month">
            {refusal === 'season' ? <Lock size={12} /> : null}{' '}
            {refusal === 'season' ? `Comes in ${MONTHS[item.month - 1]}` : `Only in ${MONTHS[item.month - 1]}`}
          </span>
        )}
      </div>
      <h3>{item.name}</h3>
      {refusal === 'owned' ? (
        <button
          type="button"
          className={`btn is-small ${isWorn ? 'is-mint' : ''}`}
          aria-pressed={isWorn}
          onClick={() => onWear(isWorn ? null : item.id)}
        >
          {isWorn ? (
            <>
              <Check size={15} strokeWidth={3.5} /> On
            </>
          ) : (
            'Put on'
          )}
        </button>
      ) : refusal === 'full' ? (
        <span className="store-price">Your bag is full</span>
      ) : refusal === 'season' ? (
        <span className="store-price num">{inLakhs(item.price)} XP</span>
      ) : refusal === 'money' ? (
        <span className="store-price">
          <span className="meter">
            <span style={{ width: `${(balance / item.price) * 100}%` }} />
          </span>
          <span className="num">
            {inLakhs(balance)} / {inLakhs(item.price)}
          </span>
        </span>
      ) : (
        <button
          type="button"
          className={`btn is-small ${sure ? 'is-ink' : 'is-yellow'}`}
          onBlur={() => setSure(false)}
          onClick={() => {
            if (sure) onBuy();
            setSure(!sure);
          }}
        >
          {sure ? `Yes, spend ${inLakhs(item.price)} XP` : `Buy: ${inLakhs(item.price)} XP`}
        </button>
      )}
      {isWorn && isDark && item.kind === 'palette' && <small>You see it in the Neobrutalism theme.</small>}
    </article>
  );
};

/** A small picture of the app in these colours. */
const PaletteShow: React.FC<{ colors: PaletteColors }> = ({ colors }) => (
  <span className="palette-show" style={{ background: colors.canvas }} aria-hidden="true">
    <span style={{ background: colors.blue }}>
      <i style={{ background: colors.yellow }} />
    </span>
    <span>
      {[colors.yellow, colors.mint, colors.lavender, colors.pink, colors.orange].map((color, i) => (
        <i key={i} style={{ background: color }} />
      ))}
    </span>
  </span>
);

const PartyShow: React.FC<{ id: string }> = ({ id }) => {
  const party = partyOf(id);
  return (
    <span className={`party-show ${party.rises ? 'is-rising' : ''}`} aria-hidden="true">
      {Array.from({ length: 7 }, (_, i) => (
        <i key={i} style={{ left: `${6 + ((i * 37) % 86)}%`, animationDelay: `${-i * 0.43}s`, color: party.colors[i % party.colors.length] }}>
          <PartySignIcon sign={party.signs[i % party.signs.length]} />
        </i>
      ))}
    </span>
  );
};
