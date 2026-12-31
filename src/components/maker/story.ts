/** The story of the app, as its maker tells it at the board. Words between stars are yellow. The times follow from the words. */
export const STORY = [
  { id: 'hello', text: 'Hello! I am *Shalin*. I am a student, and I learn from video lectures. Maybe like you.' },
  {
    id: 'back',
    text: 'But my player did not know what studying is. *Too fast* while sir was writing, *too slow* while he was talking. And the next day it had *forgotten* where I stopped.',
  },
  { id: 'own', text: 'So I built *my own*. It waits for the chalk. It keeps every note at its second. And it turns a long course into a game.' },
  { id: 'yours', text: 'First it was only for me. Now it is yours too, and it costs nothing. You only have to *press play*.' },
] as const;
export type Part = (typeof STORY)[number]['id'];
export const NAME = 'Shalin Chaudhary';

export interface Word {
  text: string;
  isYellow: boolean;
  /** Seconds from the start of the story, and how long the hand writes at it. */
  at: number;
  takes: number;
}

export interface TimedPart {
  id: Part;
  words: Word[];
  start: number;
}

/** From the end of one word to the next, and the breath after a sentence. */
const pauseAfter = (word: string) => 0.06 + (/[.!?]$/.test(word) ? 0.42 : /,$/.test(word) ? 0.18 : 0);

/** First he walks in, then he begins to write. */
const WALK_IN = 1.1;
const NEW_LINE = 0.7;

export const { parts: PARTS, seconds: SECONDS } = (() => {
  let at = WALK_IN;
  const parts = STORY.map(({ id, text }, i): TimedPart => {
    const start = i === 0 ? 0 : at;
    let isYellow = false;
    const words = text.split(' ').map((raw): Word => {
      if (raw.startsWith('*')) isYellow = true;
      const plain = raw.replaceAll('*', '');
      const word = { text: plain, isYellow, at, takes: 0.07 + plain.length * 0.034 };
      if (/\*\W*$/.test(raw) && (raw.length > 1 || !raw.startsWith('*'))) isYellow = false;
      at += word.takes + pauseAfter(plain);
      return word;
    });
    at += NEW_LINE;
    return { id, words, start };
  });
  return { parts, seconds: at };
})();
