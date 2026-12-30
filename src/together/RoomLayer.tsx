import React, { useEffect, useRef, useState } from 'react';
import { MessageCircle, Play, Users } from 'lucide-react';
import '../styles/together.css';
import { colorOf, initialOf } from './colors';
import type { AnyRoom, ChatLine, GuestRoom } from './Room';
import type { Together } from './useTogether';
import { useRoom, useRoomPart } from './useRoom';

interface RoomLayerProps {
  room: AnyRoom;
  away: Together['away'];
  isPanelOpen: boolean;
  onOpen: () => void;
  onSay: (text: string) => void;
}

const BUBBLE_MS = 6000;

/** The newest message of a friend, for a few seconds. */
function useNewest(chat: ChatLine[], isPanelOpen: boolean): ChatLine | null {
  const [shown, setShown] = useState<ChatLine | null>(null);
  const seen = useRef(chat[chat.length - 1]?.id);
  useEffect(() => {
    const last = chat[chat.length - 1];
    if (!last || last.id === seen.current) return;
    seen.current = last.id;
    if (last.isMine) return;
    setShown(last);
    const timer = window.setTimeout(() => setShown((now) => (now === last ? null : now)), BUBBLE_MS);
    return () => window.clearTimeout(timer);
  }, [chat]);
  return isPanelOpen ? null : shown;
}

/** What friends bring onto the picture: reactions, a message, and what the student has to know about the room right now. */
export const RoomLayer: React.FC<RoomLayerProps> = ({ room, away, isPanelOpen, onOpen, onSay }) => {
  const { phase, flying, chat, isBlocked, isLoading, isHost, members } = useRoom(room);
  const newest = useNewest(chat, isPanelOpen);
  // While the player is open, short messages stand on the picture
  useEffect(() => {
    const before = room.say;
    room.say = onSay;
    return () => {
      room.say = before;
    };
  }, [room, onSay]);

  const host = members.find((member) => member.isHost)?.name ?? 'your friend';
  const news =
    phase === 'back'
      ? `The connection to ${host} is gone. Looking for it…`
      : phase === 'opening' && !isHost
        ? 'Looking for the room…'
        : isLoading && !isHost
          ? `The video of ${host} is still loading…`
          : null;
  return (
    <div className="tg-layer">
      {(news || away) && (
        <div className="tg-news" role="status">
          <span>{news ?? `The others watch “${away!.title}”`}</span>
          {!news && (
            <button type="button" className="btn is-small is-yellow" onClick={away!.go ?? onOpen}>
              {away!.go ? 'Go there' : 'What now?'}
            </button>
          )}
        </div>
      )}
      {isBlocked && (
        <button type="button" className="tg-tap" onClick={() => (room as GuestRoom).tap()}>
          <span className="btn is-yellow">
            <Play size={18} fill="currentColor" /> Tap to watch with {host}
          </span>
        </button>
      )}
      <div className="tg-flying" aria-hidden="true">
        {flying.map(({ id, sign, name }) => (
          <span key={id} className="tg-fly" style={{ '--x': (parseInt(id.slice(0, 4), 36) % 100) / 100 } as React.CSSProperties}>
            <i>{sign}</i>
            {name && <b>{name}</b>}
          </span>
        ))}
      </div>
      {newest && (
        <button key={newest.id} type="button" className="tg-bubble" onClick={onOpen}>
          {newest.isNews ? <MessageCircle size={15} /> : <b style={{ background: colorOf(newest.color) }}>{newest.name}</b>}
          <span>{newest.text}</span>
        </button>
      )}
    </div>
  );
};

/** Who is in the room, as small as possible. A click opens the panel. */
export const RoomChip: React.FC<{ room: AnyRoom; isFloating?: boolean; onClick: () => void }> = ({ room, isFloating, onClick }) => {
  const members = useRoomPart(room, (view) => view.members)!;
  const phase = useRoomPart(room, (view) => view.phase);
  const others = members.length - 1;
  const text = phase !== 'open' ? 'Looking for the room' : others < 1 ? 'Waiting for friends' : `${members.length} watch together`;
  return (
    <button
      type="button"
      className={`chip tg-chip ${isFloating ? 'is-floating' : ''}`}
      onClick={onClick}
      title={text}
      aria-label={text}
      data-testid="room-chip"
    >
      <span className="tg-heads">
        {members.slice(0, 4).map((member) => (
          <i key={member.id} style={{ background: colorOf(member.color) }}>
            {initialOf(member.name)}
          </i>
        ))}
        {members.length > 4 && <i>+{members.length - 4}</i>}
      </span>
      <span className="tg-count num">
        <Users size={16} strokeWidth={2.5} /> {members.length}
      </span>
      <span className="tg-chip-text">{text}</span>
    </button>
  );
};
