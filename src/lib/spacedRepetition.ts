import { Flashcard, FlashcardStatus } from '../types/player';

// Standard SM-2 Spaced Repetition Scheduler
// Quality grades: 1 = Again (reset), 2 = Hard, 3 = Good, 4 = Easy

export type Sm2Grade = 1 | 2 | 3 | 4;

export function scheduleSm2Card(card: Flashcard, grade: Sm2Grade, now: Date = new Date()): Flashcard {
  const prevEase = card.easeFactor ?? 2.5;
  const prevInterval = card.intervalDays ?? 0;
  const prevReps = card.repetitions ?? 0;

  let nextReps = prevReps;
  let nextInterval = prevInterval;
  let nextEase = prevEase;
  let nextStatus: FlashcardStatus = card.status;

  if (grade === 1) {
    // Again: reset streak, review in 10 minutes
    nextReps = 0;
    nextInterval = 0;
    nextEase = Math.max(1.3, Number((prevEase - 0.2).toFixed(2)));
    nextStatus = 'new';
  } else {
    // Map 2/3/4 -> SM-2 q = 3/4/5
    const q = grade === 2 ? 3 : grade === 3 ? 4 : 5;
    nextEase = Math.max(
      1.3,
      Number((prevEase + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02))).toFixed(2))
    );

    if (prevReps === 0) {
      nextInterval = grade === 4 ? 4 : 1;
    } else if (prevReps === 1) {
      nextInterval = grade === 2 ? 3 : grade === 4 ? 8 : 6;
    } else {
      const mult = grade === 2 ? 1.2 : grade === 4 ? nextEase * 1.3 : nextEase;
      nextInterval = Math.max(1, Math.round(prevInterval * mult));
    }
    nextReps = prevReps + 1;
    // Require at least 2 successful reviews before labeling a card fully mastered
    nextStatus = nextReps >= 2 && (nextInterval >= 6 || grade === 4) ? 'mastered' : 'learning';
  }

  const dueDate = new Date(now.getTime());
  if (nextInterval === 0) {
    dueDate.setMinutes(dueDate.getMinutes() + 10);
  } else {
    dueDate.setDate(dueDate.getDate() + nextInterval);
  }

  return {
    ...card,
    status: nextStatus,
    reviews: card.reviews + 1,
    easeFactor: nextEase,
    intervalDays: nextInterval,
    repetitions: nextReps,
    dueAt: dueDate.toISOString(),
  };
}

export function isFlashcardDue(card: Flashcard, now: Date = new Date()): boolean {
  if (!card.dueAt) return true;
  return new Date(card.dueAt).getTime() <= now.getTime();
}

export function formatNextIntervalPreview(card: Flashcard, grade: Sm2Grade): string {
  const simulated = scheduleSm2Card(card, grade);
  const days = simulated.intervalDays ?? 0;
  if (days <= 0) return '10m';
  if (days === 1) return '1d';
  if (days < 30) return `${days}d`;
  return `${Math.round(days / 30)}mo`;
}
