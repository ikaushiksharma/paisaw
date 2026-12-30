import type { Change, Expense, ExpenseEvent } from './types.ts';

export const payerOf = (payment: Expense): string =>
  payment.shares.find((share) => share.paid > 0)?.memberId ?? '';

export const receiverOf = (payment: Expense): string =>
  payment.shares.find((share) => share.owed > 0)?.memberId ?? '';

/** Whoever confirmed a payment said that this much came from this person. */
const CONFIRMED = new Set<Change['field']>(['amount', 'payers', 'split']);

/**
 * When the person who was paid said that it arrived. An edit to how much it was or who it was between takes
 * that back. It is only information: a payment counts in the balances either way.
 */
export function confirmationOf({ events }: Expense): ExpenseEvent | null {
  const index = events.findLastIndex((event) => event.kind === 'confirm');
  const changed = events
    .slice(index + 1)
    .some((event) => event.kind === 'edit' && event.changes.some(({ field }) => CONFIRMED.has(field)));
  return changed ? null : (events[index] ?? null);
}
