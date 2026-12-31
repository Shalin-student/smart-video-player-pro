/** One for everybody in a room. The host has the first one. All of them can be read with black letters. */
export const COLORS = ['#ffe033', '#6ee7b7', '#ffa8c5', '#a9b4ff', '#ffb366', '#8fdcff', '#c8f56a', '#e3b5ff'];
export const colorOf = (color: number | undefined) => COLORS[color ?? 0] ?? COLORS[0];
export const initialOf = (name: string) => [...name.trim()][0]?.toUpperCase() ?? '?';
