/** What an hour of a lecture is made of: [what, minutes, speed]. */
export const HOUR: readonly (readonly ['write' | 'talk' | 'quiet', number, number])[] = [
  ['talk', 6, 1.5],
  ['write', 9, 1.1],
  ['quiet', 4, 1.8],
  ['talk', 10, 1.5],
  ['write', 7, 1.1],
  ['quiet', 5, 1.8],
  ['talk', 6, 1.5],
  ['write', 6, 1.1],
  ['talk', 4, 1.5],
  ['quiet', 3, 1.8],
];
