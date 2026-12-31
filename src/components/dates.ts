export const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function readableDate(iso: string | null, withYear = false): string {
  const date = new Date(iso ?? '');
  if (Number.isNaN(date.getTime())) return 'an unknown date';
  return date.toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    year: withYear ? 'numeric' : undefined,
    hour: 'numeric',
    minute: '2-digit',
  });
}
