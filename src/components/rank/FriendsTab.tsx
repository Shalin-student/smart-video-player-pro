import React, { useState } from 'react';
import { ClipboardPaste, Copy, Share2, Swords, UserPlus, Users, X } from 'lucide-react';
import type { Tone } from '../../app/toasts';
import type { UpdateLibrary } from '../../app/useLibrary';
import { emblemOf } from '../../game/art';
import { mondayOf } from '../../game/calendar';
import type { Playing } from '../../game/engine';
import { CodeProblem, myself, readCode, withFriend, withoutFriend, writeCode } from '../../game/friends';
import { rankAt } from '../../game/ranks';
import type { Friend } from '../../game/types';
import '../../styles/friends.css';
import { formatDurationHuman } from '../../utils/format';
import { count } from '../dates';
import { Art } from './Art';
import { useNow } from './useNow';

const PROBLEMS: Record<CodeProblem, string> = {
  none: 'There is no code in this text. It begins with SVP-.',
  broken: 'This code is not complete, or somebody changed it. Ask for it again.',
  newer: 'This code is from a newer version of the app. Load the page again.',
};
type SortBy = 'minutes' | 'rating' | 'streak';

/** A leaderboard without any server: friends send each other a code with the numbers of the week. */
export const FriendsTab: React.FC<{ state: Playing; update: UpdateLibrary; onNotify: (text: string, tone?: Tone) => void }> = ({
  state,
  update,
  onNotify,
}) => {
  const me = myself(state, useNow(60_000));
  const { friends } = state.game;
  const [text, setText] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [sort, setSort] = useState<SortBy>('minutes');
  const [rivalId, setRivalId] = useState<string | null>(null);
  const week = mondayOf(state.game.day);
  const code = writeCode(me);
  const message = `This week I studied ${formatDurationHuman(me.minutes * 60)}. I am ${rankAt(me.rating).name} (${me.rating}). Beat me! Paste this code in Smart Video Player Pro, under Rank and quests, Friends:\n${code}`;

  const add = (from: string) => {
    const read = readCode(from);
    if (!read.ok) {
      setProblem(PROBLEMS[read.problem]);
      return;
    }
    setProblem(null);
    setText('');
    if (read.friend.id === me.id) {
      onNotify('That is your own code. Send it to a friend.', 'info');
      return;
    }
    const isNew = !friends.some((friend) => friend.id === read.friend.id);
    update((s) => withFriend(s, read.friend));
    setRivalId(read.friend.id);
    onNotify(isNew ? `${read.friend.name} is on your list.` : `${read.friend.name} is up to date.`, 'success');
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(message);
      onNotify('Copied. Send it to a friend.', 'success');
    } catch {
      onNotify('Copying is not allowed here. Mark the code and copy it yourself.', 'info');
    }
  };

  // Only the minutes of this week can be compared
  const minutesOf = (friend: Friend) => (friend.week === week ? friend.minutes : 0);
  const value = (friend: Friend) => (sort === 'minutes' ? minutesOf(friend) : friend[sort]);
  const board = [me, ...friends].sort((a, b) => value(b) - value(a) || b.rating - a.rating);
  const rival = friends.find((friend) => friend.id === rivalId) ?? friends[0];

  return (
    <>
      <div className="rank-two">
        <section className="card card-pad">
          <h2 className="card-title">
            <Share2 size={20} /> Your code of this week
          </h2>
          <p className="rank-about">It holds your name, rating, study time and streak, nothing else. It goes only to whom you send it.</p>
          <output className="friend-code num" data-testid="my-code">
            {code}
          </output>
          <div className="friend-buttons">
            <button type="button" className="btn is-yellow" onClick={() => void copy()}>
              <Copy size={16} /> Copy for a friend
            </button>
            {typeof navigator.share === 'function' && (
              <button type="button" className="btn" onClick={() => void navigator.share({ text: message }).catch(() => {})}>
                <Share2 size={16} /> Share
              </button>
            )}
          </div>
        </section>
        <section className="card card-pad">
          <h2 className="card-title">
            <UserPlus size={20} /> Add a friend
          </h2>
          <p className="rank-about">Paste the message that your friend sent you. A new code every week keeps the race fresh.</p>
          <form
            className="friend-add"
            onSubmit={(event) => {
              event.preventDefault();
              add(text);
            }}
          >
            <textarea
              className="field"
              value={text}
              placeholder="SVP-…"
              aria-label="Code of a friend"
              data-testid="friend-code"
              onChange={(event) => {
                setText(event.target.value);
                setProblem(null);
              }}
              onPaste={(event) => {
                const pasted = event.clipboardData.getData('text');
                if (!readCode(pasted).ok) return;
                event.preventDefault();
                add(pasted);
              }}
            />
            {problem && (
              <p className="problem" role="alert">
                <X size={18} /> {problem}
              </p>
            )}
            <button type="submit" className="btn is-mint" disabled={text.trim() === ''}>
              <ClipboardPaste size={16} /> Add
            </button>
          </form>
        </section>
      </div>

      <section className="card card-pad">
        <div className="card-bar">
          <h2 className="card-title">
            <Users size={20} /> Leaderboard
          </h2>
          <div className="segment" role="group" aria-label="Sort by">
            {(
              [
                ['minutes', 'This week'],
                ['rating', 'Rating'],
                ['streak', 'Streak'],
              ] as const
            ).map(([id, label]) => (
              <button key={id} type="button" aria-pressed={sort === id} onClick={() => setSort(id)}>
                {label}
              </button>
            ))}
          </div>
        </div>
        <ol className="board">
          {board.map((friend, i) => {
            const isMe = friend.id === me.id;
            const isOld = friend.week !== week;
            return (
              <li key={friend.id} className={`${isMe ? 'is-me' : ''} is-place-${i + 1}`} data-testid="board-row">
                <span className="board-place num">{i + 1}</span>
                <Art drawing={emblemOf(friend.rating)} />
                <div>
                  <b className="is-cut">{isMe ? `${friend.name} (you)` : friend.name}</b>
                  <small>
                    {rankAt(friend.rating).name} <span className="num">{friend.rating}</span>
                  </small>
                </div>
                <span className="board-value">
                  <b>{isOld ? 'Old code' : formatDurationHuman(friend.minutes * 60)}</b>
                  <small>{count(friend.streak, 'day')} streak</small>
                </span>
                {!isMe && (
                  <button
                    type="button"
                    className="btn is-icon is-small"
                    aria-label={`Remove ${friend.name}`}
                    onClick={() => update((s) => withoutFriend(s, friend.id))}
                  >
                    <X size={16} />
                  </button>
                )}
              </li>
            );
          })}
        </ol>
        {friends.length === 0 && <p className="rank-about">You are alone here. Send your code to a friend, and ask for the code of your friend.</p>}
      </section>

      {rival && (
        <section className="card card-pad" data-testid="duel">
          <div className="card-bar">
            <h2 className="card-title">
              <Swords size={20} /> Head to head
            </h2>
            {friends.length > 1 && (
              <div className="segment" role="group" aria-label="Choose a friend">
                {friends.map((friend) => (
                  <button key={friend.id} type="button" aria-pressed={friend === rival} onClick={() => setRivalId(friend.id)}>
                    {friend.name}
                  </button>
                ))}
              </div>
            )}
          </div>
          <Duel me={me} rival={rival} isOld={rival.week !== week} />
        </section>
      )}
    </>
  );
};

const Duel: React.FC<{ me: Friend; rival: Friend; isOld: boolean }> = ({ me, rival, isOld }) => {
  const rows: [string, number, number, (value: number) => string][] = [
    ['Rating', me.rating, rival.rating, (n) => String(n)],
    ...(isOld
      ? []
      : ([['Study time this week', me.minutes, rival.minutes, (n: number) => formatDurationHuman(n * 60)]] as [
          string,
          number,
          number,
          (value: number) => string,
        ][])),
    ['Streak', me.streak, rival.streak, (n) => count(n, 'day')],
  ];
  return (
    <div className="duel">
      <div className="duel-names">
        <b className="is-cut">{me.name}</b>
        <span>VS</span>
        <b className="is-cut">{rival.name}</b>
      </div>
      {rows.map(([name, mine, theirs, text]) => {
        const sum = Math.max(1, mine + theirs);
        return (
          <div key={name} className="duel-row">
            <b className={mine >= theirs ? 'is-ahead' : ''}>{text(mine)}</b>
            <span>{name}</span>
            <b className={theirs >= mine ? 'is-ahead' : ''}>{text(theirs)}</b>
            <span className="duel-bar" aria-hidden="true">
              <i style={{ width: `${(mine / sum) * 100}%` }} />
              <i style={{ width: `${(theirs / sum) * 100}%` }} />
            </span>
          </div>
        );
      })}
      {isOld && <p className="rank-about">The code of {rival.name} is from another week. Ask for a new one to compare the study time.</p>}
    </div>
  );
};
