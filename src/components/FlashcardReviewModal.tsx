import React, { useEffect, useMemo, useState } from 'react';
import { Brain, CheckCircle2, Clock, Repeat, Sparkles, X } from 'lucide-react';
import { Flashcard } from '../types/player';
import { formatNextIntervalPreview, isFlashcardDue, Sm2Grade } from '../lib/spacedRepetition';
import { formatTime } from '../utils/format';

interface FlashcardReviewModalProps {
  flashcards: Flashcard[];
  videoTitles: Record<string, string>;
  onGradeCard: (cardId: string, grade: Sm2Grade) => void;
  onJumpToCard: (playlistId: string, videoId: string, timestamp: number) => void;
  onReplayExplanation?: (playlistId: string, videoId: string, timestamp: number) => void;
  onClose: () => void;
}

export const FlashcardReviewModal: React.FC<FlashcardReviewModalProps> = ({
  flashcards,
  videoTitles,
  onGradeCard,
  onJumpToCard,
  onReplayExplanation,
  onClose,
}) => {
  const [onlyDue, setOnlyDue] = useState(true);
  const [sessionQueue, setSessionQueue] = useState<Flashcard[]>(() => {
    const due = flashcards.filter((c) => isFlashcardDue(c));
    return due;
  });
  const [reviewedCount, setReviewedCount] = useState(0);
  const [flipped, setFlipped] = useState(false);

  const dueCount = useMemo(() => flashcards.filter((c) => isFlashcardDue(c)).length, [flashcards]);

  const startQueue = (useOnlyDue: boolean) => {
    const next = useOnlyDue ? flashcards.filter((c) => isFlashcardDue(c)) : flashcards.slice();
    setOnlyDue(useOnlyDue);
    setSessionQueue(next);
    setReviewedCount(0);
    setFlipped(false);
  };

  // Lookup latest card metadata (easeFactor/interval) from live state while iterating stable sessionQueue
  const activeCardId = sessionQueue[reviewedCount]?.id;
  const activeCard = useMemo(
    () => (activeCardId ? flashcards.find((c) => c.id === activeCardId) ?? sessionQueue[reviewedCount] : null),
    [activeCardId, flashcards, sessionQueue, reviewedCount]
  );
  const finishedSession = sessionQueue.length > 0 && reviewedCount >= sessionQueue.length;

  const submitGrade = (grade: Sm2Grade) => {
    if (!activeCard) return;
    onGradeCard(activeCard.id, grade);
    setFlipped(false);
    setReviewedCount((c) => c + 1);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
        return;
      }
      if (finishedSession || !activeCard) return;
      if (e.key === ' ') {
        e.preventDefault();
        setFlipped((f) => !f);
      } else if (flipped) {
        if (e.key === '1') submitGrade(1);
        if (e.key === '2') submitGrade(2);
        if (e.key === '3') submitGrade(3);
        if (e.key === '4') submitGrade(4);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeCard, flipped, finishedSession]);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card"
        style={{ maxWidth: 660, padding: 24 }}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="SM-2 Spaced Repetition Review Session"
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Brain size={20} color="var(--accent)" />
            <div>
              <div style={{ fontSize: 16, fontWeight: 800, color: 'var(--text-bright)' }}>
                SM-2 Spaced-Repetition Review
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                {dueCount} due now · {flashcards.length} total cards · Press Space to flip, 1–4 to grade
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button
              className="icon-btn"
              style={{ height: 30, fontSize: 11.5 }}
              onClick={() => startQueue(!onlyDue)}
            >
              {onlyDue ? `Due Only (${dueCount})` : `All (${flashcards.length})`}
            </button>
            <button className="icon-btn" onClick={onClose}>
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Progress Bar */}
        {sessionQueue.length > 0 && (
          <div className="mini-progress" style={{ height: 7, marginBottom: 18 }}>
            <div
              className="mini-progress-fill done"
              style={{ width: `${Math.min(100, Math.round((reviewedCount / sessionQueue.length) * 100))}%` }}
            />
          </div>
        )}

        {finishedSession ? (
          <div style={{ textAlign: 'center', padding: '28px 16px' }}>
            <CheckCircle2 size={44} color="var(--success)" style={{ marginBottom: 10 }} />
            <h2 style={{ margin: '0 0 8px', color: 'var(--text-bright)' }}>Review Session Complete!</h2>
            <p style={{ color: 'var(--text-muted)', fontSize: 13.5, marginBottom: 18 }}>
              You reviewed {reviewedCount} active-recall card(s). SM-2 has scheduled your next optimal review dates automatically.
            </p>
            <div style={{ display: 'flex', justifyContent: 'center', gap: 10 }}>
              <button className="btn-secondary" onClick={() => startQueue(false)}>
                <Sparkles size={14} /> Review All Again
              </button>
              <button className="btn-primary" onClick={onClose}>
                Back to Studio
              </button>
            </div>
          </div>
        ) : activeCard ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div className="flashcard-scene" onClick={() => setFlipped((f) => !f)}>
              <div className={`flashcard-inner ${flipped ? 'is-flipped' : ''}`} style={{ minHeight: 260 }}>
                <div className="flashcard-face front" style={{ padding: 20 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span className="pill-tag tag-question">
                      CARD {Math.min(sessionQueue.length, reviewedCount + 1)} / {sessionQueue.length}
                    </span>
                    <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                      {videoTitles[activeCard.videoId] ?? 'Lesson'} · EF {(activeCard.easeFactor ?? 2.5).toFixed(2)}
                    </span>
                  </div>
                  {activeCard.thumbnail && (
                    <img
                      src={activeCard.thumbnail}
                      alt="Visual frame cue"
                      style={{ width: '100%', maxHeight: 130, objectFit: 'cover', borderRadius: 8, margin: '10px 0' }}
                    />
                  )}
                  <div style={{ fontSize: 18, fontWeight: 700, color: 'var(--text-bright)', lineHeight: 1.45, margin: '12px 0' }}>
                    {activeCard.front}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)', textAlign: 'center' }}>
                    Click card or press <span className="kbd">Space</span> to reveal answer
                  </div>
                </div>

                <div className="flashcard-face back" style={{ padding: 20 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <span className="pill-tag tag-review">ANSWER</span>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {onReplayExplanation && (
                        <button
                          className="icon-btn"
                          style={{ height: 28, fontSize: 11.5, borderColor: 'var(--teal)', color: 'var(--teal)' }}
                          onClick={(e) => {
                            e.stopPropagation();
                            onReplayExplanation(activeCard.playlistId, activeCard.videoId, activeCard.timestamp);
                            onClose();
                          }}
                          title="Loop the explanation clip from -8s to +12s around this card's timestamp"
                        >
                          <Repeat size={12} /> Replay Explanation (-8s/+12s)
                        </button>
                      )}
                      <button
                        className="icon-btn"
                        style={{ height: 28, fontSize: 11.5 }}
                        onClick={(e) => {
                          e.stopPropagation();
                          onJumpToCard(activeCard.playlistId, activeCard.videoId, activeCard.timestamp);
                          onClose();
                        }}
                      >
                        <Clock size={12} /> Watch @ {formatTime(activeCard.timestamp)}
                      </button>
                    </div>
                  </div>
                  <div style={{ fontSize: 15.5, lineHeight: 1.6, color: 'var(--text-bright)', margin: '14px 0', whiteSpace: 'pre-line' }}>
                    {activeCard.back}
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-muted)', textAlign: 'center' }}>
                    Rate how well you remembered (keys 1–4)
                  </div>
                </div>
              </div>
            </div>

            {/* SM-2 4-Grade Buttons with Live Next-Interval Previews */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8 }}>
              {(
                [
                  [1, '1 · Again', 'var(--danger-soft)'],
                  [2, '2 · Hard', 'var(--warning-soft)'],
                  [3, '3 · Good', 'var(--accent-soft)'],
                  [4, '4 · Easy', 'var(--success-soft)'],
                ] as const
              ).map(([grade, label, bg]) => (
                <button
                  key={grade}
                  className="btn-secondary"
                  style={{ height: 48, flexDirection: 'column', gap: 2, background: bg, padding: '4px 6px' }}
                  onClick={() => submitGrade(grade)}
                >
                  <span style={{ fontSize: 12, fontWeight: 800 }}>{label}</span>
                  <span style={{ fontSize: 10.5, opacity: 0.78, fontFamily: 'monospace' }}>
                    {formatNextIntervalPreview(activeCard, grade)}
                  </span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div style={{ textAlign: 'center', padding: 26 }}>
            <CheckCircle2 size={38} color="var(--success)" style={{ marginBottom: 8 }} />
            <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-bright)', marginBottom: 6 }}>
              {flashcards.length > 0 ? 'All Caught Up!' : 'No Flashcards Yet'}
            </div>
            <p style={{ color: 'var(--text-muted)', fontSize: 13, marginBottom: 16 }}>
              {flashcards.length > 0
                ? 'Zero cards are due right now. Come back on your next scheduled SM-2 interval, or review all cards anyway.'
                : 'Press B while watching or open Studio Tools → Cards to create your first active-recall card.'}
            </p>
            {flashcards.length > 0 && (
              <button className="btn-primary" onClick={() => startQueue(false)}>
                <Sparkles size={14} /> Review All {flashcards.length} Cards Anyway
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
