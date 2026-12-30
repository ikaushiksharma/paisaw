import type { Expense, Repeat } from './types.ts';

/** Stops an old expense from filling a group if no one has opened the app for years. */
const MAX_COPIES = 60;

const DAY = 86_400_000;

/**
 * The day after `date` on which it is due again. `anchor` is the day of the month it started on, so
 * rent on the 31st falls on 28 February and is back on the 31st in March.
 */
export function nextDate(date: string, repeat: Repeat, anchor: number): string {
  if (repeat === 'week') return new Date(Date.parse(date) + 7 * DAY).toISOString().slice(0, 10);
  const [year = 0, month = 0] = date.split('-').map(Number);
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(anchor, lastDay))).toISOString().slice(0, 10);
}

/**
 * The copies of a repeating expense that are due by today, and the original, which stops repeating.
 * Only the newest copy repeats, so editing it changes what comes next and leaves the past alone.
 */
export function addDueCopies(expense: Expense, today: string, now: string): Expense[] {
  const { repeat, repeatDay } = expense;
  if (!repeat || expense.deleted) return [];
  const copies: Expense[] = [];
  let date = nextDate(expense.date, repeat, repeatDay);
  while (date <= today && copies.length < MAX_COPIES) {
    copies.push({
      ...expense,
      id: crypto.randomUUID(),
      date,
      repeat: null,
      photoId: null,
      events: [],
      rev: 1,
      createdAt: now,
      updatedBy: expense.createdBy,
      updatedAt: now,
    });
    date = nextDate(date, repeat, repeatDay);
  }
  const newest = copies.at(-1);
  if (!newest) return [];
  newest.repeat = repeat;
  // The new revision refuses an edit made offline on the old one, which would start a second series.
  return [{ ...expense, repeat: null, rev: expense.rev + 1 }, ...copies];
}
