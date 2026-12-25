// Working days: Monday to Saturday, without the days in calendar.csv.
const plus = (iso: string, n: number) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const works = (iso: string, closed: string[]) => new Date(`${iso}T00:00:00Z`).getUTCDay() !== 0 && !closed.includes(iso);
/** Moves n working days on. With 0 it stays, or goes to the next working day. */
export function addWork(iso: string, n: number, closed: string[]): string {
  let d = iso;
  while (!works(d, closed)) d = plus(d, 1);
  for (let left = n; left > 0; ) { d = plus(d, 1); if (works(d, closed)) left--; }
  return d;
}
/** The last working day that is n working days before. */
export function backWork(iso: string, n: number, closed: string[]): string {
  let d = iso;
  for (let left = n; left > 0; ) { d = plus(d, -1); if (works(d, closed)) left--; }
  return d;
}
export function workBetween(a: string, b: string, closed: string[]): number {
  if (b <= a) return 0;
  let n = 0;
  for (let d = plus(a, 1); d <= b; d = plus(d, 1)) if (works(d, closed)) n++;
  return n;
}
export const calendarDays = plus;
export function workDays(from: string, to: string, closed: string[]): string[] {
  const out: string[] = [];
  for (let d = from; d <= to; d = plus(d, 1)) if (works(d, closed)) out.push(d);
  return out;
}
