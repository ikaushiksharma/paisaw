import { categoryLabel } from './categories.ts';
import { dayLabel } from './dates.ts';
import { formatMoney } from './money.ts';
import type { Change, Expense } from './types.ts';

const payersOf = ({ shares }: Expense) => shares.filter((share) => share.paid > 0);

/** With one payer, a new amount alone doesn't change who paid. */
function samePayers(before: Expense, after: Expense): boolean {
  const [old, now] = [payersOf(before), payersOf(after)];
  if (old.length !== now.length) return false;
  return old.every(({ memberId, paid }) =>
    now.some((share) => share.memberId === memberId && (now.length === 1 || share.paid === paid)),
  );
}

/** How it was split, without the amounts that follow from the total. */
function splitOf({ method, items, shares }: Expense): string {
  if (method === 'items') return JSON.stringify(items);
  const typed = shares.filter((share) => share.input !== null).map((share) => [share.memberId, share.input]);
  return JSON.stringify([method, typed.toSorted()]);
}

/** What someone changed about an expense, for its history. */
export function changesBetween(before: Expense, after: Expense): Change[] {
  const changes: Change[] = [];
  for (const field of ['description', 'amount', 'date', 'category'] as const) {
    if (before[field] !== after[field]) changes.push({ field, from: before[field], to: after[field] });
  }
  if (!samePayers(before, after)) changes.push({ field: 'payers' });
  if (splitOf(before) !== splitOf(after)) changes.push({ field: 'split' });
  if (before.repeat !== after.repeat) changes.push({ field: 'repeat' });
  if (before.note !== after.note) changes.push({ field: 'note' });
  return changes;
}

const FIELD_NAMES: Record<Change['field'], string> = {
  description: 'the name',
  amount: 'the amount',
  date: 'the date',
  category: 'the category',
  payers: 'who paid',
  split: 'the split',
  repeat: 'how it repeats',
  note: 'the note',
};

function valueText(field: Change['field'], value: string | number, currency: string): string {
  if (field === 'amount') return formatMoney(Number(value), currency);
  if (field === 'date') return dayLabel(String(value));
  return field === 'category' ? categoryLabel(String(value)) : `“${value}”`;
}

function changeText({ field, from, to }: Change, currency: string): string {
  if (from === undefined || to === undefined) return FIELD_NAMES[field];
  return `${FIELD_NAMES[field]} from ${valueText(field, from, currency)} to ${valueText(field, to, currency)}`;
}

const listFormat = new Intl.ListFormat('en-IN', { type: 'conjunction' });

/** "the amount from ₹100 to ₹200 and the split" */
export const changesText = (changes: Change[], currency: string): string =>
  listFormat.format(changes.map((change) => changeText(change, currency)));
