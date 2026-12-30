const pad = (value: number) => String(value).padStart(2, '0');

const toDay = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

/** Today as YYYY-MM-DD in the person's own time zone. */
export const today = () => toDay(new Date());

/** The day of a moment, in the person's own time zone. */
export const dayOf = (at: string) => toDay(new Date(at));

const sameYear = new Intl.DateTimeFormat('en-IN', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
});
const otherYear = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

/** "Today", "Yesterday", "Sat, 26 Dec", or "26 Dec 2025" for another year. */
export function dayLabel(day: string, now = new Date()): string {
  if (day === toDay(now)) return 'Today';
  if (day === toDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1))) return 'Yesterday';
  const format = day.startsWith(String(now.getFullYear())) ? sameYear : otherYear;
  return format.format(new Date(day));
}

/** "26 Dec 2026", for something read on another day than it was made. */
export const fullDay = (day: string): string => otherYear.format(new Date(day));
