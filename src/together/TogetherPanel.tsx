import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy, Crown, DoorOpen, FolderOpen, LogOut, MessageCircle, Plus, Send, Share2, Users, VolumeX, X } from 'lucide-react';
import { hasFingers } from '../app/useMedia';
import { pickPersistentLocalFiles, supportsFilePicker } from '../lib/mediaVault';
import '../styles/together.css';
import { formatTime } from '../utils/format';
import { readCode, showCode } from './code';
import { colorOf, initialOf } from './colors';
import { inviteLink, joinLink } from './invite';
import { canConnect } from './links';
import { FlapBoard } from './FlapBoard';
import type { AnyRoom, HostRoom, RoomView } from './Room';
import { Tuner } from './Tuner';
import { useRoom } from './useRoom';
import { readName, type Together } from './useTogether';
import { type Member, MOST_LETTERS, MOST_MEMBERS, REACTIONS } from './wire';

interface TogetherPanelProps {
  together: Together;
  profileName: string;
  /** Next to the player, or in a window on all other pages. The window has its own title and its own X. */
  isInWindow?: boolean;
}

/** Copies a text and says so on the button for a moment. */
const CopyButton: React.FC<{ text: string; label: string; className?: string }> = ({ text, label, className = '' }) => {
  const [state, setState] = useState<'' | 'done' | 'failed'>('');
  useEffect(() => {
    if (!state) return;
    const timer = window.setTimeout(() => setState(''), 2200);
    return () => window.clearTimeout(timer);
  }, [state]);
  const copy = () =>
    void (navigator.clipboard?.writeText(text) ?? Promise.reject(new Error('no clipboard'))).then(
      () => setState('done'),
      () => setState('failed')
    );
  return (
    <button type="button" className={`btn ${className}`} onClick={copy}>
      {state === 'done' ? <Check size={16} /> : <Copy size={16} />}{' '}
      {state === 'done' ? 'Copied' : state === 'failed' ? 'Please copy it by hand' : label}
    </button>
  );
};

const LetterBox: React.FC<{ label: string; text: string }> = ({ label, text }) => (
  <textarea
    className="field tg-letter"
    readOnly
    rows={3}
    aria-label={label}
    value={text}
    onFocus={(event) => event.currentTarget.select()}
    onKeyDown={(event) => event.stopPropagation()}
  />
);

/* ---------- Before: open a room, or come into one ---------- */

const Entrance: React.FC<TogetherPanelProps> = ({ together, profileName }) => {
  const { invite } = together;
  const [name, setName] = useState(() => readName(profileName));
  const [text, setText] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [isBusy, setBusy] = useState(false);
  const invited = invite && 'code' in invite ? readCode(invite.code) : null;
  const letter = invite && 'letter' in invite ? invite.letter : null;
  const isInvited = invite !== null;
  const own = name.trim() || 'Friend';

  if (!canConnect())
    return (
      <p className="problem" role="alert">
        This browser cannot connect to other devices. Use a new version of Chrome, Edge, Firefox or Safari.
      </p>
    );
  const comeIn = () => {
    if (letter) {
      setBusy(true);
      void together.takeInvite(own, letter).then((found) => {
        setProblem(found);
        setBusy(false);
      });
      return;
    }
    const code = invited ?? readCode(text);
    if (code) together.join(own, code);
    else
      setProblem(
        isInvited ? 'The code in this link is not complete. Ask your friend for it.' : 'A code has 8 letters and numbers, for example KRTM-7429.'
      );
  };
  const nameField = (
    <label className="field-label">
      Your name
      <input
        className="field"
        value={name}
        maxLength={24}
        placeholder="So that your friends know you"
        autoComplete="nickname"
        onChange={(event) => setName(event.target.value)}
      />
    </label>
  );
  return (
    <form
      className="tg-entrance"
      onSubmit={(event) => {
        event.preventDefault();
        if (isInvited || text.trim()) comeIn();
        else together.host(own);
      }}
    >
      {isInvited ? (
        <div className="tg-invited">
          <h3>You are invited!</h3>
          {invited && <FlapBoard text={showCode(invited)} />}
          <p>Your friend watches a lecture and wants you to be there.</p>
        </div>
      ) : (
        <>
          <Desks />
          <p className="tg-lead">
            Press Play, and it plays for all of you, <b>at the same second</b>. Every device plays its own file in full quality. Only Play, Pause and
            your drawings travel, never the video.
          </p>
        </>
      )}
      {nameField}
      {isInvited ? (
        <button type="submit" className="btn is-yellow tg-big" disabled={isBusy} data-testid="room-come-in">
          <DoorOpen size={19} /> {isBusy ? 'One moment…' : 'Come in'}
        </button>
      ) : (
        <>
          <button type="button" className="btn is-yellow tg-big" onClick={() => together.host(own)} data-testid="room-open">
            <Users size={19} /> Open a room
          </button>
          <div className="tg-or">
            <span>or</span>
          </div>
          <div className="tg-join">
            <label className="field-label">
              Code of a friend
              <input
                className="field num"
                value={text}
                placeholder="KRTM-7429"
                autoCapitalize="characters"
                autoComplete="off"
                spellCheck={false}
                data-testid="room-code-field"
                onChange={(event) => {
                  setText(event.target.value);
                  setProblem(null);
                }}
              />
            </label>
            <button type="submit" className="btn is-ink" disabled={!text.trim()} data-testid="room-join">
              Come in
            </button>
          </div>
        </>
      )}
      {problem && (
        <p className="problem" role="alert">
          {problem}
        </p>
      )}
      <details className="more">
        <summary>What do you all need?</summary>
        <ul className="tg-list">
          <li>The same video: a file that each of you has, a YouTube video, or a link.</li>
          <li>Internet, but very little: about as much as a chat.</li>
          <li>Up to {MOST_MEMBERS} people in one room.</li>
        </ul>
        <p>
          A free public helper brings your devices together. It only sees scrambled text. After that, they talk to each other directly, as in a video
          call. So give the code only to people you know. There is no account and no server of ours.
        </p>
      </details>
    </form>
  );
};

/** Two desks with their own screens. One line of chalk makes them play together. */
const Desks: React.FC = () => (
  <svg className="tg-desks" viewBox="0 0 300 118" aria-hidden="true">
    <path className="tg-desks-line" d="M92 64 C118 30 180 98 208 60" />
    {[
      [10, 'a'],
      [204, 'b'],
    ].map(([x, id]) => (
      <g key={id} transform={`translate(${x} 18)`} className={`tg-desk is-${id}`}>
        <rect width="86" height="56" rx="2" />
        <path className="tg-desk-play" d="M36 18 L54 28 L36 38 Z" />
        <path className="tg-desk-bar" d="M8 47 H78" />
        <circle className="tg-desk-dot" cx="8" cy="47" r="4" />
        <path className="tg-desk-foot" d="M-2 62 H88 L94 72 H-8 Z" />
      </g>
    ))}
    <g className="tg-desks-button">
      <rect x="133" y="46" width="34" height="34" />
      <path d="M145 55 L158 63 L145 71 Z" />
    </g>
  </svg>
);

/* ---------- The ticket: how friends come in ---------- */

const Ticket: React.FC<{ room: HostRoom; view: RoomView }> = ({ room, view }) => {
  const { code, isHelperReady, letter, members } = view;
  const [isLate, setLate] = useState(false);
  useEffect(() => {
    if (isHelperReady) return;
    const timer = window.setTimeout(() => setLate(true), 9000);
    return () => {
      window.clearTimeout(timer);
      setLate(false);
    };
  }, [isHelperReady]);
  const [answer, setAnswer] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  // Somebody has come in with it. The next friend needs a new one
  const count = members.length;
  useEffect(() => {
    setAnswer('');
    setProblem(null);
  }, [count]);
  const link = code ? joinLink(code) : '';
  const canShare = typeof navigator.share === 'function' && hasFingers();
  const byText = (
    <div className="tg-by-text">
      {!letter ? (
        <button type="button" className="btn is-small" onClick={() => void room.writeInvite()}>
          Write an invite
        </button>
      ) : (
        <ol>
          <li>
            Send this to <b>one</b> friend, for example on WhatsApp.
            <LetterBox label="Invite" text={inviteLink(letter)} />
            <CopyButton text={inviteLink(letter)} label="Copy the invite" className="is-small is-yellow" />
          </li>
          <li>
            Your friend opens it and sends you an answer. Paste it here.
            <textarea
              className="field tg-letter"
              rows={2}
              value={answer}
              aria-label="Answer of your friend"
              onChange={(event) => {
                setAnswer(event.target.value);
                setProblem(null);
              }}
              onKeyDown={(event) => event.stopPropagation()}
            />
            {problem && (
              <p className="problem" role="alert">
                {problem}
              </p>
            )}
            <button
              type="button"
              className="btn is-small is-ink"
              disabled={!answer.trim()}
              onClick={() => void room.takeAnswer(answer).then(setProblem)}
            >
              Connect
            </button>
          </li>
        </ol>
      )}
    </div>
  );
  if (!code)
    return (
      <section className="tg-ticket">
        <p>Codes need a safe address (https). Here, invite your friends with a text.</p>
        {byText}
      </section>
    );
  return (
    <section className="tg-ticket" aria-label="Invite friends">
      <FlapBoard text={showCode(code)} />
      <p className={`tg-door ${isHelperReady ? 'is-open' : isLate ? 'is-late' : ''}`} role="status">
        <i />
        {isHelperReady
          ? 'The door is open. Send this code to your friends.'
          : isLate
            ? 'No helper answers. Invite with a text instead.'
            : 'Opening the door…'}
      </p>
      <div className="tg-ticket-buttons">
        <CopyButton text={link} label="Copy link" className="is-small is-yellow" />
        {canShare && (
          <button
            type="button"
            className="btn is-small"
            onClick={() =>
              void navigator
                .share({ title: 'Watch together', text: `Watch a lecture with me. The code is ${showCode(code)}`, url: link })
                .catch(() => {})
            }
          >
            <Share2 size={16} /> Share
          </button>
        )}
      </div>
      <details className="more" open={isLate || letter !== null || undefined}>
        <summary>Invite with a text, without any helper</summary>
        {byText}
      </details>
    </section>
  );
};

/* ---------- Who is here ---------- */

function statusOf({ isHost, state, drift, isOther }: Member): string {
  if (isHost) return 'leads';
  if (state === 'apart') return 'paused alone';
  if (state === 'searching') return 'looks for the lecture';
  if (state === 'waiting') return 'opens the lecture';
  const far = Math.abs(drift);
  if (far >= 100) return `${(far / 1000).toFixed(1)} s ${drift > 0 ? 'ahead' : 'behind'}`;
  return isOther ? 'in time, other file' : 'in time';
}

const People: React.FC<{ room: AnyRoom; view: RoomView }> = ({ room, view }) => {
  const { members, me, isHost, mode } = view;
  const host = members.find((member) => member.isHost);
  return (
    <section className="tg-people" aria-label="Friends in the room">
      <Tuner members={members} />
      <ul>
        {members.map((member) => (
          <li key={member.id} className={`is-${member.state}`}>
            <i className="tg-head-sign" style={{ background: colorOf(member.color) }}>
              {initialOf(member.name)}
            </i>
            <span className="tg-who">
              <b className="is-cut">
                {member.name}
                {member.id === me && ' (you)'}
              </b>
              <small title={member.isDirect ? undefined : 'Your networks do not let you meet directly. It works through the helper, a bit slower.'}>
                {statusOf(member)}
                {!member.isDirect && ' · through the helper'}
              </small>
            </span>
            {member.isMuted && <VolumeX size={16} aria-label="Sound off" />}
            {member.isHost && <Crown size={16} aria-label="Host" />}
            {isHost && !member.isHost && (
              <button
                type="button"
                className="btn is-icon is-small is-flat"
                aria-label={`Remove ${member.name}`}
                title="Remove from the room"
                onClick={() => (room as HostRoom).remove(member.id)}
              >
                <X size={16} />
              </button>
            )}
          </li>
        ))}
      </ul>
      <div className="tg-mode">
        <h3>Who can play, pause and jump?</h3>
        {isHost ? (
          <div className="segment is-full" role="group" aria-label="Who can play, pause and jump?">
            <button type="button" aria-pressed={mode === 'host'} onClick={() => (room as HostRoom).setMode('host')}>
              Only me
            </button>
            <button type="button" aria-pressed={mode === 'all'} onClick={() => (room as HostRoom).setMode('all')}>
              Everybody
            </button>
          </div>
        ) : (
          <p>{mode === 'all' ? 'Everybody in this room.' : `Only ${host?.name ?? 'the host'}. Your Pause stops only your own video.`}</p>
        )}
      </div>
    </section>
  );
};

/* ---------- The lecture, for guests ---------- */

const LectureFinder: React.FC<{ together: Together; view: RoomView }> = ({ together, view }) => {
  const { lecture, members } = view;
  const field = useRef<HTMLInputElement | null>(null);
  const host = members.find((member) => member.isHost)?.name ?? 'Your friend';
  if (!lecture)
    return (
      <section className="tg-lecture">
        <p>
          <b>{host}</b> has not opened a lecture yet. It opens here by itself.
        </p>
      </section>
    );
  if (!together.away) return null;
  const choose = async () => {
    if (!supportsFilePicker()) {
      field.current?.click();
      return;
    }
    const picked = await pickPersistentLocalFiles();
    if (picked?.length)
      await together.addFiles(
        picked.map(({ file }) => file),
        new Map(picked.map(({ file, handle }) => [file, handle]))
      );
  };
  return (
    <section className="tg-lecture is-missing">
      <h3>{host} watches</h3>
      <p>
        <b>{lecture.title}</b> {lecture.duration > 0 && <span className="num">{formatTime(lecture.duration)}</span>}
      </p>
      {together.away.go ? (
        <button type="button" className="btn is-small is-yellow" onClick={together.away.go}>
          Go there
        </button>
      ) : lecture.kind === 'file' ? (
        <>
          <p>This video is not in your library. Choose the same file on your device: it stays there, nothing is uploaded.</p>
          <button type="button" className="btn is-small is-yellow" onClick={() => void choose()} data-testid="room-choose-file">
            <FolderOpen size={16} /> Choose the file
          </button>
          <input
            ref={field}
            type="file"
            accept="video/*,.mkv,.avi,.m4v"
            hidden
            onChange={(event) => {
              const files = Array.from(event.target.files ?? []);
              event.target.value = '';
              void together.addFiles(files);
            }}
          />
        </>
      ) : (
        <button type="button" className="btn is-small is-yellow" onClick={together.addLink} data-testid="room-add-link">
          <Plus size={16} /> Add it and watch
        </button>
      )}
    </section>
  );
};

/* ---------- Chat ---------- */

const Chat: React.FC<{ room: AnyRoom; view: RoomView }> = ({ room, view }) => {
  const [text, setText] = useState('');
  const list = useRef<HTMLDivElement | null>(null);
  const { chat } = view;
  useEffect(() => {
    const el = list.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [chat]);
  const send = () => {
    room.chat(text);
    setText('');
  };
  return (
    <>
      <div ref={list} className="tg-chat" role="log" aria-label="Chat">
        {chat.length === 0 && <p className="tg-chat-empty">Write something. Only this room can read it, and it is gone when the room closes.</p>}
        {chat.map((line) =>
          line.isNews ? (
            <p key={line.id} className="tg-chat-news">
              {line.text}
            </p>
          ) : (
            <p key={line.id} className={line.isMine ? 'is-mine' : ''}>
              <b style={{ background: colorOf(line.color) }}>{line.isMine ? 'You' : line.name}</b>
              <span>{line.text}</span>
            </p>
          )
        )}
      </div>
      <form
        className="tg-write"
        onSubmit={(event) => {
          event.preventDefault();
          send();
        }}
      >
        <input
          className="field"
          value={text}
          maxLength={MOST_LETTERS}
          placeholder="Write to the room"
          aria-label="Message"
          autoComplete="off"
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => event.stopPropagation()}
        />
        <button type="submit" className="btn is-icon is-blue" disabled={!text.trim()} aria-label="Send">
          <Send size={17} />
        </button>
      </form>
    </>
  );
};

/* ---------- The whole panel ---------- */

const InRoom: React.FC<TogetherPanelProps & { room: AnyRoom }> = ({ together, room, isInWindow }) => {
  const view = useRoom(room);
  const [tab, setTab] = useState<'people' | 'chat'>('people');
  const { phase, isHost, letter, code, isQuiet, chat, members } = view;
  const isIn = phase === 'open' || phase === 'back';
  const [read, setRead] = useState(chat.length);
  useEffect(() => {
    if (tab === 'chat') setRead(chat.length);
  }, [tab, chat.length]);
  const unread = chat.slice(read).filter(({ isMine, isNews }) => !isMine && !isNews).length;
  const buttons = (
    <>
      <button type="button" className="btn is-small is-pink" onClick={together.leave} aria-label="Leave the room" data-testid="room-leave">
        <LogOut size={15} /> <span>Leave</span>
      </button>
      {!isInWindow && (
        <button type="button" className="btn is-icon is-small" onClick={() => together.setOpen(false)} aria-label="Close the panel">
          <X size={18} />
        </button>
      )}
    </>
  );
  if (!isIn)
    return (
      <>
        <div className="tg-head">
          <h2>{code ? 'Knocking…' : 'Almost there'}</h2>
          {buttons}
        </div>
        <div className="tg-body">
          {code && <FlapBoard text={showCode(code)} />}
          {letter ? (
            <div className="tg-by-text">
              <p>
                Now send this answer back to your friend. The room opens as soon as <b>your friend</b> has pasted it.
              </p>
              <LetterBox label="Your answer" text={`answer: ${letter}`} />
              <CopyButton text={`answer: ${letter}`} label="Copy the answer" className="is-yellow" />
            </div>
          ) : (
            <p className="tg-lead" role="status">
              {isQuiet
                ? 'Nobody answers yet. Is the room of your friend open, and is the code right? I keep knocking.'
                : 'Looking for the room of your friend. This takes a few seconds.'}
            </p>
          )}
        </div>
      </>
    );
  return (
    <>
      <div className="tg-head">
        <div className="segment" role="tablist">
          <button type="button" role="tab" aria-selected={tab === 'people'} onClick={() => setTab('people')}>
            <Users size={15} /> <span>Friends</span> <span className="num">{members.length}</span>
          </button>
          <button type="button" role="tab" aria-selected={tab === 'chat'} onClick={() => setTab('chat')} data-testid="room-chat-tab">
            <MessageCircle size={15} /> <span>Chat</span> {unread > 0 && <i className="tg-unread num">{unread}</i>}
          </button>
        </div>
        {buttons}
      </div>
      <div className={`tg-body is-${tab}`}>
        {tab === 'chat' ? (
          <Chat room={room} view={view} />
        ) : (
          <>
            {!isHost && <LectureFinder together={together} view={view} />}
            {isHost && !view.lecture && <p className="tg-lead">Now open a lecture. It opens on the devices of your friends too.</p>}
            {isHost && <Ticket room={room as HostRoom} view={view} />}
            <People room={room} view={view} />
          </>
        )}
      </div>
      <div className="tg-foot" role="group" aria-label="Reactions">
        {REACTIONS.map((sign) => (
          <button key={sign} type="button" onClick={() => room.react(sign)} aria-label={`React with ${sign}`}>
            {sign}
          </button>
        ))}
      </div>
    </>
  );
};

export const TogetherPanel: React.FC<TogetherPanelProps> = (p) => {
  const { room, setOpen } = p.together;
  if (room) return <InRoom {...p} room={room} />;
  return (
    <>
      {!p.isInWindow && (
        <div className="tg-head">
          <h2>Watch together</h2>
          <button type="button" className="btn is-icon is-small" onClick={() => setOpen(false)} aria-label="Close the panel">
            <X size={18} />
          </button>
        </div>
      )}
      <div className="tg-body">
        <Entrance {...p} />
      </div>
    </>
  );
};
