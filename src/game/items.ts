import { monthOf } from './calendar';
import type { ItemKind } from './types';

/** The colours of the Neobrutalism look that a palette changes. */
export interface PaletteColors {
  canvas: string;
  hover: string;
  /** Large areas with white letters. All others carry black letters. */
  blue: string;
  yellow: string;
  mint: string;
  lavender: string;
  pink: string;
  orange: string;
}

export interface Item {
  id: string;
  kind: ItemKind | 'shield';
  name: string;
  price: number;
  about?: string;
  colors?: PaletteColors;
  /** Only sold in this month of every year (1 to 12). */
  month?: number;
}

const palette = (id: string, name: string, price: number, colors: string, month?: number): Item => {
  const [canvas, hover, blue, yellow, mint, lavender, pink, orange] = colors.split(' ').map((color) => `#${color}`);
  return { id: `palette-${id}`, kind: 'palette', name, price, month, colors: { canvas, hover, blue, yellow, mint, lavender, pink, orange } };
};

export const ITEMS: Item[] = [
  { id: 'shield', kind: 'shield', name: 'Streak shield', price: 5000, about: 'Saves your streak on a day off. It is used by itself.' },

  palette('mango', 'Mango Lassi', 6000, 'fff4de ffe6ab c2410c ffb000 ffd9a0 ffc2a8 ff9d8a ff8f3d'),
  palette('mint', 'Mint Chutney', 6000, 'eefbf3 c9f5da 0f766e 7ee8a2 a7f3d0 b8e6ff ffd6a5 d9f99d'),
  palette('berry', 'Berry Pop', 9000, 'fff0f7 ffd6ea be185d ff7ab8 ffc6de d8b4fe fda4c4 fdba9b'),
  palette('ink', 'Blue Ink', 9000, 'eef3ff cfdcff 1e3a8a 7cc4ff a5f3fc c7d2fe bae6fd fcd34d'),
  palette('grape', 'Grape Soda', 14000, 'f6f0ff e4d3ff 6d28d9 c084fc a5b4fc ddd6fe f5a8e8 fbcfe8'),
  palette('retro', 'Retro Arcade', 20000, 'fdf6e3 ffe69a c81e1e fcbf49 8ecae6 eae2b7 f79d4d ffb703'),
  palette('forest', 'Forest Walk', 20000, 'f3f5ea dfe8c1 3f6212 d4e157 a3d977 cfe8a9 f4c16d e9a23b'),
  palette('slate', 'Chalk and Slate', 30000, 'f2f2f0 dcdcd8 1f2937 e7e5e4 d6d3d1 e5e7eb cbd5e1 d4d4d8'),

  palette('kites', 'Kite Festival', 12000, 'eef8ff d6efff 0369a1 fde047 7dd3fc fca5a5 fdba74 86efac', 1),
  palette('rose', 'Red Rose', 12000, 'fff1f2 ffdbe0 9f1239 fda4af fecdd3 f9a8d4 fb7185 fcd34d', 2),
  palette('holi', 'Holi Colours', 12000, 'fffdf2 fdeaff a21caf fde047 4ade80 f0abfc fb7fb4 fb923c', 3),
  palette('summer', 'Summer Break', 12000, 'fffbea fff0b3 0e7490 facc15 67e8f9 fde68a fda07a fdba74', 4),
  palette('hills', 'Blue Hills', 12000, 'f0f5f4 d7eae6 155e75 99d5c9 bfe3d0 a9c6e8 f5d0a9 e8b4a0', 5),
  palette('rain', 'First Rain', 12000, 'eef4f7 dbe8f5 1d4ed8 93c5fd a7d8c9 c3cfe2 b5c7f2 d3e4a8', 6),
  palette('monsoon', 'Monsoon Green', 12000, 'effaf0 d5f5dc 166534 86efac bbf7d0 bae6fd d9f99d fde68a', 7),
  palette('freedom', 'Freedom Day', 12000, 'fffaf2 ffe8cc 166f38 ffa94d 8ce99a a5c8ff ffc078 ff922b', 8),
  palette('leaves', 'Golden Leaves', 12000, 'fdf5e6 f8e3bd 92400e f6ad55 e9d8a6 f2cc8f e98f77 ee9b00', 9),
  palette('lights', 'Festival of Lights', 12000, 'fff6e5 ffe7ad 7c2d12 ffc53d ffe08a e9b8ff ff8fab ff9f1c', 10),
  palette('fair', 'Winter Fair', 12000, 'f5f3ff e5e0ff 4338ca fcd34d 99f6e4 c4b5fd fda4af fdba74', 11),
  palette('snow', 'Snow and Cocoa', 12000, 'f4f7fb e3edf9 5b3a29 cfe8ff d8f3ee dbe4ff f2c9b8 e6b89c', 12),

  { id: 'party-marigold', kind: 'party', name: 'Marigold rain', price: 6000 },
  { id: 'party-planes', kind: 'party', name: 'Paper planes', price: 9000 },
  { id: 'party-coins', kind: 'party', name: 'Rain of coins', price: 12000 },
  { id: 'party-rockets', kind: 'party', name: 'Rockets', price: 18000 },
  { id: 'party-stars', kind: 'party', name: 'Falling stars', price: 26000 },
  { id: 'party-crowns', kind: 'party', name: 'Crowns', price: 45000 },

  { id: 'frame-tape', kind: 'frame', name: 'Washi tape', price: 5000 },
  { id: 'frame-comic', kind: 'frame', name: 'Comic burst', price: 10000 },
  { id: 'frame-film', kind: 'frame', name: 'Film strip', price: 16000 },
  { id: 'frame-gold', kind: 'frame', name: 'Golden ticket', price: 32000 },
  { id: 'frame-fire', kind: 'frame', name: 'On fire', price: 55000 },
  { id: 'frame-galaxy', kind: 'frame', name: 'Galaxy', price: 90000 },

  { id: 'title-bird', kind: 'title', name: 'Early Bird', price: 3000 },
  { id: 'title-formula', kind: 'title', name: 'Formula Hunter', price: 5000 },
  { id: 'title-night', kind: 'title', name: 'Night Shift', price: 5000 },
  { id: 'title-syllabus', kind: 'title', name: 'Syllabus Slayer', price: 8000 },
  { id: 'title-chain', kind: 'title', name: 'Chain Breaker', price: 12000 },
  { id: 'title-topper', kind: 'title', name: 'Topper in Training', price: 18000 },
  { id: 'title-monk', kind: 'title', name: 'Silent Monk', price: 25000 },
  { id: 'title-exam', kind: 'title', name: 'Exam Crusher', price: 40000 },
  { id: 'title-storm', kind: 'title', name: 'The Unstoppable', price: 65000 },
  { id: 'title-legend', kind: 'title', name: 'Living Legend', price: 120000 },
];

export const itemOf = (id: string | undefined) => ITEMS.find((item) => item.id === id);
export const isOnSale = (item: Item, day: string) => item.month === undefined || Number(monthOf(day).slice(5)) === item.month;
