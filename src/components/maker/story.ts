/** The story of the app, as its maker tells it at the board. Words between stars are yellow. The times follow from the words. */
export const STORY = [
  { id: 'hello', name: 'Hello', text: 'Hello! I am *Shalin*. I am a student, and I learn from video lectures. Maybe like you.' },
  {
    id: 'back',
    name: 'The problem',
    text: 'But my player did not know what studying is. *Too fast* while sir was writing, *too slow* while he was talking. And the next day it had *forgotten* where I stopped.',
  },
  {
    id: 'own',
    name: 'The idea',
    text: 'So I built *my own*. It waits for the chalk. It keeps every note at its second. And it turns a long course into a game.',
  },
  { id: 'yours', name: 'For you', text: 'First it was only for me. Now it is yours too, and it costs nothing. You only have to *press play*.' },
] as const;
export type Part = (typeof STORY)[number]['id'];
export const NAME = 'Shalin Chaudhary';

export interface Word {
  text: string;
  isYellow: boolean;
  /** Seconds from the start of the story. */
  at: number;
}

/** So long a hand needs for a word, and for the breath after it. */
const secondsFor = (word: string) => 0.13 + word.length * 0.034 + (/[.!?]$/.test(word) ? 0.42 : /,$/.test(word) ? 0.18 : 0);

export interface TimedPart {
  id: Part;
  name: string;
  words: Word[];
  start: number;
  end: number;
}

/** First he walks in, then he begins to write. */
const WALK_IN = 1.1;
const NEW_LINE = 0.7;

export const { parts: PARTS, seconds: SECONDS } = (() => {
  let at = WALK_IN;
  const parts = STORY.map(({ id, name, text }, i): TimedPart => {
    const start = i === 0 ? 0 : at;
    let isYellow = false;
    const words = text.split(' ').map((raw): Word => {
      if (raw.startsWith('*')) isYellow = true;
      const word = { text: raw.replaceAll('*', ''), isYellow, at };
      if (/\*\W*$/.test(raw) && (raw.length > 1 || !raw.startsWith('*'))) isYellow = false;
      at += secondsFor(word.text);
      return word;
    });
    at += NEW_LINE;
    return { id, name, words, start, end: at };
  });
  return { parts, seconds: at + 0.6 };
})();
