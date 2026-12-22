import { describe, expect, it } from 'vitest';
import {
  formatNextIntervalPreview,
  isFlashcardDue,
  scheduleSm2Card,
} from '../lib/spacedRepetition';
import { Flashcard } from '../types/player';

function makeCard(overrides: Partial<Flashcard> = {}): Flashcard {
  return {
    id: 'fc-1',
    videoId: 'v-1',
    playlistId: 'p-1',
    timestamp: 12,
    front: 'What is SM-2?',
    back: 'Spaced repetition algorithm',
    status: 'new',
    reviews: 0,
    createdAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('SM-2 Spaced Repetition Scheduler', () => {
  it('progresses Good ratings through 1d -> 6d -> EF*interval', () => {
    const baseNow = new Date('2026-12-19T10:00:00.000Z');
    const c1 = scheduleSm2Card(makeCard(), 3, baseNow);
    expect(c1.intervalDays).toBe(1);
    expect(c1.repetitions).toBe(1);
    expect(c1.status).toBe('learning');

    const c2 = scheduleSm2Card(c1, 3, baseNow);
    expect(c2.intervalDays).toBe(6);
    expect(c2.repetitions).toBe(2);
    expect(c2.status).toBe('mastered');

    const c3 = scheduleSm2Card(c2, 3, baseNow);
    expect(c3.intervalDays).toBeGreaterThanOrEqual(12);
  });

  it('resets streak on Again (1) and respects easeFactor floor of 1.3', () => {
    let card = makeCard({ easeFactor: 1.4, repetitions: 3, intervalDays: 14, status: 'mastered' });
    card = scheduleSm2Card(card, 1);
    expect(card.repetitions).toBe(0);
    expect(card.intervalDays).toBe(0);
    expect(card.status).toBe('new');
    expect(card.easeFactor).toBe(1.3);
    expect(formatNextIntervalPreview(card, 1)).toBe('10m');
  });

  it('does not prematurely mark a brand-new card as mastered on first Easy rating', () => {
    const first = scheduleSm2Card(makeCard(), 4);
    expect(first.repetitions).toBe(1);
    expect(first.status).toBe('learning');

    const second = scheduleSm2Card(first, 4);
    expect(second.repetitions).toBe(2);
    expect(second.status).toBe('mastered');
  });

  it('evaluates due cards accurately', () => {
    const now = new Date('2026-12-19T12:00:00.000Z');
    expect(isFlashcardDue(makeCard(), now)).toBe(true);
    expect(isFlashcardDue(makeCard({ dueAt: '2026-12-18T12:00:00.000Z' }), now)).toBe(true);
    expect(isFlashcardDue(makeCard({ dueAt: '2026-12-25T12:00:00.000Z' }), now)).toBe(false);
  });
});
