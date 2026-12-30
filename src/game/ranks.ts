/** The way of a student in seven eras. Each one has its own spirit. */
export interface Era {
  sign: string;
  name: string;
  motto: string;
}

export interface Rank {
  /** Also the name of the badge picture. */
  id: string;
  name: string;
  hindi: string;
  /** What this rank says about the student. */
  about: string;
  /** The thought that goes with its badge. */
  saying: string;
  /** The lowest rating of this rank. */
  from: number;
  /** Black letters can be read on it. */
  color: string;
  /** Its place in `ERAS`. */
  era: number;
  /** Some ranks have stars: a new one after so many points, up to the next rank. The last one goes on for ever. */
  starEvery?: number;
}

export const ERAS: Era[] = [
  { sign: '🌱', name: 'The Awakening', motto: 'Discover your potential.' },
  { sign: '🔥', name: 'The Discipline', motto: 'Conquer your distractions.' },
  { sign: '⚔️', name: 'The Rise', motto: 'Turn effort into ability.' },
  { sign: '🧠', name: 'The Intellect', motto: 'Develop extraordinary thinking.' },
  { sign: '💎', name: 'The Mastery', motto: 'Create knowledge and inspire others.' },
  { sign: '👑', name: 'The Legends', motto: 'Become someone others aspire to be.' },
  { sign: '♾️', name: 'Beyond Mastery', motto: 'There is always more to learn.' },
];

export const RANKS: Rank[] = [
  {
    id: 'jigyasu',
    name: 'Jigyasu',
    hindi: 'जिज्ञासु',
    about: 'The Curious Seeker',
    saying: 'One question lights the lamp.',
    from: 0,
    color: '#a7e8c3',
    era: 0,
  },
  {
    id: 'pathik',
    name: 'Pathik',
    hindi: 'पथिक',
    about: 'The Pathfinder',
    saying: 'The road opens for those who walk.',
    from: 800,
    color: '#6fdca4',
    era: 0,
  },
  {
    id: 'shishya',
    name: 'Shishya',
    hindi: 'शिष्य',
    about: 'The Apprentice',
    saying: 'Open the book, and it opens you.',
    from: 950,
    color: '#3fcf8e',
    era: 0,
  },
  {
    id: 'abhyasi',
    name: 'Abhyasi',
    hindi: 'अभ्यासी',
    about: 'The Consistent Practitioner',
    saying: 'Bead by bead, day by day.',
    from: 1100,
    color: '#ffc6a5',
    era: 1,
  },
  {
    id: 'ekagra',
    name: 'Ekagra',
    hindi: 'एकाग्र',
    about: 'The Focused One',
    saying: 'One arrow. One target. No phone.',
    from: 1250,
    color: '#ffa27d',
    era: 1,
  },
  {
    id: 'sadhak',
    name: 'Sadhak',
    hindi: 'साधक',
    about: 'The Devoted Pursuer',
    saying: 'The lotus rises out of the mud.',
    from: 1400,
    color: '#ff7f5e',
    era: 1,
  },
  {
    id: 'daksh',
    name: 'Daksh',
    hindi: 'दक्ष',
    about: 'The Skilled One',
    saying: 'The eagle sees what others miss.',
    from: 1550,
    color: '#bcdfff',
    era: 2,
  },
  {
    id: 'shilpi',
    name: 'Shilpi',
    hindi: 'शिल्पी',
    about: 'The Artisan',
    saying: 'Every hour is a stroke of the chisel.',
    from: 1700,
    color: '#8bc5ff',
    era: 2,
  },
  {
    id: 'anveshak',
    name: 'Anveshak',
    hindi: 'अन्वेषक',
    about: 'The Discoverer',
    saying: 'You no longer follow maps. You draw them.',
    from: 1850,
    color: '#5caaff',
    era: 2,
  },
  {
    id: 'parkhi',
    name: 'Parkhi',
    hindi: 'पारखी',
    about: 'The Discerning Mind',
    saying: 'You see the gem inside the stone.',
    from: 2000,
    color: '#dfcbff',
    era: 3,
  },
  {
    id: 'manishi',
    name: 'Manishi',
    hindi: 'मनीषी',
    about: 'The Deep Thinker',
    saying: 'Deep roots carry wide branches.',
    from: 2200,
    color: '#c6a5ff',
    era: 3,
  },
  {
    id: 'visharad',
    name: 'Visharad',
    hindi: 'विशारद',
    about: 'The Expert',
    saying: 'The swan takes the milk, leaves the water.',
    from: 2400,
    color: '#ae82ff',
    era: 3,
  },
  {
    id: 'chanakya',
    name: 'Chanakya',
    hindi: 'चाणक्य',
    about: 'The Grand Strategist',
    saying: 'You win before the game begins.',
    from: 2600,
    color: '#ffb8d0',
    era: 4,
  },
  {
    id: 'acharya',
    name: 'Acharya',
    hindi: 'आचार्य',
    about: 'The Master Teacher',
    saying: 'Who teaches, learns twice.',
    from: 2800,
    color: '#ff90b5',
    era: 4,
  },
  {
    id: 'praneta',
    name: 'Praneta',
    hindi: 'प्रणेता',
    about: 'The Pioneer',
    saying: 'You begin what others will follow.',
    from: 3050,
    color: '#ff6d9c',
    era: 4,
  },
  {
    id: 'dhurandhar',
    name: 'Dhurandhar',
    hindi: 'धुरंधर',
    about: 'The Formidable Master',
    saying: 'You carry what others put down.',
    from: 3300,
    color: '#ffe694',
    era: 5,
  },
  {
    id: 'diggaj',
    name: 'Diggaj',
    hindi: 'दिग्गज',
    about: 'The Titan',
    saying: 'The elephants that hold up the sky.',
    from: 3600,
    color: '#ffd057',
    era: 5,
  },
  {
    id: 'maharathi',
    name: 'Maharathi',
    hindi: 'महारथी',
    about: 'The Ultimate Master',
    saying: 'One warrior against ten thousand.',
    from: 4000,
    color: '#ffb526',
    era: 5,
  },
  {
    id: 'ananta',
    name: 'ANANTA',
    hindi: 'अनंत',
    about: 'The Endless Learner',
    saying: 'There is no last page.',
    from: 4400,
    color: '#8fdcff',
    era: 6,
    starEvery: 400,
  },
  {
    id: 'chakravarti',
    name: 'Chakravarti',
    hindi: 'चक्रवर्ती',
    about: 'The Emperor of Knowledge',
    saying: 'Your wheel rolls past every border.',
    from: 9600,
    color: '#7ee6a8',
    era: 6,
  },
  {
    id: 'god',
    name: 'GOD',
    hindi: 'परम देव',
    about: 'The God of Learning',
    saying: 'The lamp of the first day lights the world.',
    from: 10_000,
    color: '#fff1b8',
    era: 6,
    starEvery: 500,
  },
];

/** Every rank, and every star, has so many small steps. So the next one is always near. */
export const STEPS = 3;
const ROMAN = ['I', 'II', 'III'];

/** Everybody starts here: some points below the second rank, which comes after two or three lectures. */
export const START_RATING = 700;

export interface RankNow extends Rank {
  /** 0 when this rank has no stars, or before the first one. Then 1, 2, 3 …, for GOD without an end. */
  star: number;
  /** 1, 2 or 3. */
  step: number;
  /** The name with its star, and with its step. */
  title: string;
  full: string;
  /** Where the next step begins, and its name. */
  nextStep: number;
  nextStepName: string;
  /** Where the next rank or star begins, and its name. There is always one. */
  next: number;
  nextName: string;
  nextRank: Rank;
  /** How much of the way to it is done, from 0 to 1. */
  part: number;
}

/** GOD is alone at first, and its stars come after that. ANANTA begins with its first star. */
const firstStar = (rank: Rank) => (rank.id === 'god' ? 0 : 1);
const titleOf = (rank: Rank, star: number) => (star > 0 ? `${rank.name} ★${star}` : rank.name);

/** One place on the ladder, without looking at the steps in it. */
function placeAt(rating: number): { rank: Rank; star: number; from: number; to: number } {
  const index = RANKS.reduce((found, rank, i) => (rating >= rank.from ? i : found), 0);
  const rank = RANKS[index];
  const end = RANKS[index + 1]?.from ?? Infinity;
  if (!rank.starEvery) return { rank, star: 0, from: rank.from, to: end };
  const passed = Math.floor((rating - rank.from) / rank.starEvery);
  const from = rank.from + passed * rank.starEvery;
  return { rank, star: passed + firstStar(rank), from, to: Math.min(end, from + rank.starEvery) };
}

export function rankAt(rating: number): RankNow {
  const { rank, star, from, to } = placeAt(rating);
  // Nobody begins at 0, so the steps of the first rank begin at the start
  const low = Math.max(from, Math.min(START_RATING, to - STEPS));
  const starts = Array.from({ length: STEPS }, (_, i) => Math.round(low + ((to - low) * i) / STEPS));
  const step = Math.max(1, starts.filter((start) => rating >= start).length);
  const next = placeAt(to);
  const title = titleOf(rank, star);
  const nextName = titleOf(next.rank, next.star);
  return {
    ...rank,
    from,
    star,
    step,
    title,
    full: `${title} ${ROMAN[step - 1]}`,
    nextStep: step < STEPS ? starts[step] : to,
    nextStepName: step < STEPS ? `${title} ${ROMAN[step]}` : nextName,
    next: to,
    nextName,
    nextRank: next.rank,
    part: Math.max(0, Math.min(1, (rating - low) / (to - low))),
  };
}

/** Where every rank and every star begins between two ratings. */
export function placesBetween(low: number, high: number): { from: number; to: number; rank: Rank; title: string }[] {
  const places = [];
  for (let at = low; at < high;) {
    const { rank, star, from, to } = placeAt(at);
    places.push({ from, to, rank, title: titleOf(rank, star) });
    at = to;
  }
  return places;
}
