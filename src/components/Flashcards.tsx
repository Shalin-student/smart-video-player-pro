import React, { useEffect, useMemo, useState } from 'react';
import { Check, Pencil, Play, Plus, Trash2 } from 'lucide-react';
import { formatNextIntervalPreview, isFlashcardDue, Sm2Grade } from '../lib/spacedRepetition';
import '../styles/cards.css';
import { Flashcard, Playlist } from '../types/player';
import { formatTime } from '../utils/format';
import { Window } from './Window';

/** A new card, or changes to one that exists (with `id`). */
export type CardDraft = Pick<Flashcard, 'videoId' | 'playlistId' | 'timestamp' | 'front' | 'back' | 'thumbnail'> & { id?: string };

interface FlashcardsProps {
  cards: Flashcard[];
  playlists: Playlist[];
  /** Opens with this card in the editor, for example made from a note. */
  draft: CardDraft | null;
  /** Lecture for a card that is written here. */
  current: { playlistId: string; videoId: string } | null;
  onSave: (draft: CardDraft) => void;
  onDelete: (id: string) => void;
  onGrade: (id: string, grade: Sm2Grade) => void;
  onOpenVideo: (playlistId: string, videoId: string, time: number) => void;
  onClose: () => void;
}

const GRADES: [Sm2Grade, string, string][] = [
  [1, 'Again', 'is-pink'],
  [2, 'Hard', 'is-orange'],
  [3, 'Good', 'is-mint'],
  [4, 'Easy', 'is-lavender'],
];

export const Flashcards: React.FC<FlashcardsProps> = ({ cards, playlists, draft, current, onSave, onDelete, onGrade, onOpenVideo, onClose }) => {
  const [tab, setTab] = useState<'repeat' | 'all'>('repeat');
  const [editing, setEditing] = useState<CardDraft | null>(draft);
  /** The cards of this session. A card that was not known comes again at the end. */
  const [queue, setQueue] = useState(() => cards.filter((card) => isFlashcardDue(card)).map((card) => card.id));
  const [done, setDone] = useState(0);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  const card = cards.find((c) => c.id === queue[0]) ?? null;
  const lectures = useMemo(() => new Map(playlists.flatMap((p) => p.videos.map((v) => [v.id, v.title] as const))), [playlists]);
  const shown = useMemo(() => {
    const words = query.trim().toLowerCase();
    return cards.filter((c) => !words || `${c.front} ${c.back} ${lectures.get(c.videoId) ?? ''}`.toLowerCase().includes(words));
  }, [cards, query, lectures]);

  const grade = (value: Sm2Grade) => {
    if (!card) return;
    onGrade(card.id, value);
    setQueue(([first, ...rest]) => (value === 1 ? [...rest, first] : rest));
    if (value > 1) setDone((n) => n + 1);
    setOpen(false);
  };

  const repeating = tab === 'repeat' && !editing && card !== null;
  useEffect(() => {
    if (!repeating) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === ' ') {
        event.preventDefault();
        setOpen(true);
      } else if (open && ['1', '2', '3', '4'].includes(event.key)) grade(Number(event.key) as Sm2Grade);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (editing) {
    const ready = editing.front.trim() !== '' && editing.back.trim() !== '';
    const close = () => (draft ? onClose() : setEditing(null));
    return (
      <Window
        title={editing.id ? 'Change card' : 'New flashcard'}
        onClose={close}
        footer={
          <>
            <button type="button" className="btn" onClick={close}>
              Cancel
            </button>
            <button
              type="button"
              className="btn is-yellow"
              disabled={!ready}
              onClick={() => {
                onSave({ ...editing, front: editing.front.trim(), back: editing.back.trim() });
                close();
              }}
            >
              <Check size={16} /> Save card
            </button>
          </>
        }
      >
        <div className="card-form">
          <label className="field-label">
            Question
            <textarea
              data-autofocus
              className="field"
              rows={2}
              value={editing.front}
              placeholder="What is the formula for compound interest?"
              onChange={(event) => setEditing({ ...editing, front: event.target.value })}
            />
          </label>
          <label className="field-label">
            Answer
            <textarea className="field" rows={4} value={editing.back} onChange={(event) => setEditing({ ...editing, back: event.target.value })} />
          </label>
          {editing.thumbnail && <img src={editing.thumbnail} alt="Picture from the lecture" />}
        </div>
      </Window>
    );
  }

  const writeNew = () => current && setEditing({ ...current, timestamp: 0, front: '', back: '' });

  return (
    <Window title="Flashcards" onClose={onClose} testId="flashcards">
      <div className="cards-tabs">
        <div className="segment" role="tablist">
          <button type="button" role="tab" aria-selected={tab === 'repeat'} onClick={() => setTab('repeat')}>
            Repeat ({queue.length})
          </button>
          <button type="button" role="tab" aria-selected={tab === 'all'} onClick={() => setTab('all')}>
            All cards ({cards.length})
          </button>
        </div>
        {current && (
          <button type="button" className="btn is-small is-yellow" onClick={writeNew}>
            <Plus size={16} /> New
          </button>
        )}
      </div>

      {tab === 'repeat' && card && (
        <div className="flash">
          <div className={`flash-card ${open ? 'is-open' : ''}`}>
            <small className="is-cut">{lectures.get(card.videoId) ?? 'Lecture'}</small>
            <p className="flash-front">{card.front}</p>
            {open && (
              <>
                <p className="flash-back">{card.back}</p>
                {card.thumbnail && <img src={card.thumbnail} alt="Picture from the lecture" />}
                {card.timestamp > 0 && (
                  <button type="button" className="btn is-small" onClick={() => onOpenVideo(card.playlistId, card.videoId, card.timestamp)}>
                    <Play size={14} fill="currentColor" /> Watch at {formatTime(card.timestamp)}
                  </button>
                )}
              </>
            )}
          </div>
          {open ? (
            <div className="flash-grades">
              {GRADES.map(([value, label, color]) => (
                <button key={value} type="button" className={`btn ${color}`} title={`Key ${value}`} onClick={() => grade(value)}>
                  {label}
                  <small className="num">{formatNextIntervalPreview(card, value)}</small>
                </button>
              ))}
            </div>
          ) : (
            <button type="button" className="btn is-yellow" data-autofocus onClick={() => setOpen(true)}>
              Show answer
            </button>
          )}
        </div>
      )}
      {tab === 'repeat' && !card && (
        <div className="empty">
          <strong>{cards.length === 0 ? 'No flashcards yet' : 'All cards are done for now'}</strong>
          <p>
            {cards.length === 0
              ? 'Turn a note into a card: in the player, press the settings button, then Notes, then the card button. You can also write one here.'
              : `${done > 0 ? `You repeated ${done} ${done === 1 ? 'card' : 'cards'}. ` : ''}Cards come back just before you would forget them.`}
          </p>
        </div>
      )}

      {tab === 'all' && (
        <div className="cards-all">
          {cards.length > 8 && (
            <input className="field" type="search" placeholder="Search cards" value={query} onChange={(event) => setQuery(event.target.value)} />
          )}
          {shown.map((c) => (
            <div key={c.id} className="cards-row">
              <div>
                <strong>{c.front}</strong>
                <span>{c.back}</span>
                <small>
                  {lectures.get(c.videoId) ?? 'Lecture'} ·{' '}
                  {isFlashcardDue(c)
                    ? 'repeat now'
                    : `again on ${new Date(c.dueAt!).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`}
                </small>
              </div>
              <button type="button" className="btn is-icon is-small" aria-label={`Change card: ${c.front}`} onClick={() => setEditing(c)}>
                <Pencil size={15} />
              </button>
              <button type="button" className="btn is-icon is-small" aria-label={`Delete card: ${c.front}`} onClick={() => onDelete(c.id)}>
                <Trash2 size={15} />
              </button>
            </div>
          ))}
          {shown.length === 0 && <p className="empty">No cards here.</p>}
        </div>
      )}
    </Window>
  );
};
