import { getTableColumns, inArray, sql } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { expenseEvents, expenses, expenseShares } from '../db/schema.ts';
import type { Expense, Group } from '../lib/types.ts';

/** For a row that exists: every column takes the value that was sent, except where it belongs. */
const { id: _id, groupId: _groupId, ...changeable } = getTableColumns(expenses);
const newValues = Object.fromEntries(
  Object.entries(changeable).map(([key, column]) => [key, sql.raw(`excluded."${column.name}"`)]),
);

/** Writes the expenses that differ, all together, and their shares and events only if those changed. */
export async function persistExpenses(tx: Db, before: Group | null, after: Group): Promise<void> {
  const old = new Map(before?.expenses.map((expense) => [expense.id, expense]));
  const changed = after.expenses.filter((expense) => old.get(expense.id) !== expense);
  if (changed.length === 0) return;

  const toRow = ({ shares: _shares, events: _events, photoId: _photoId, ...row }: Expense) => ({
    ...row,
    groupId: after.id,
  });
  const added = changed.filter(({ id }) => !old.has(id));
  const edited = changed.filter(({ id }) => old.has(id));
  // Kept apart, so that a new expense with the ID of one in another group is refused, not written over it.
  if (added.length > 0) await tx.insert(expenses).values(added.map(toRow));
  if (edited.length > 0) {
    await tx
      .insert(expenses)
      .values(edited.map(toRow))
      .onConflictDoUpdate({ target: expenses.id, set: newValues });
  }

  const newEvents = changed.flatMap(({ id, events }) => {
    const known = new Set(old.get(id)?.events.map((event) => event.id));
    return events.filter((event) => !known.has(event.id)).map((event) => ({ ...event, expenseId: id }));
  });
  if (newEvents.length > 0) await tx.insert(expenseEvents).values(newEvents);
  const goneEvents = edited.flatMap(({ id, events }) => {
    const kept = new Set(events.map((event) => event.id));
    return (old.get(id)?.events ?? []).filter((event) => !kept.has(event.id)).map((event) => event.id);
  });
  if (goneEvents.length > 0) await tx.delete(expenseEvents).where(inArray(expenseEvents.id, goneEvents));

  const split = changed.filter(({ id, shares }) => old.get(id)?.shares !== shares);
  const splitAgain = split.filter(({ id }) => old.has(id)).map(({ id }) => id);
  if (splitAgain.length > 0) {
    await tx.delete(expenseShares).where(inArray(expenseShares.expenseId, splitAgain));
  }
  const shares = split.flatMap((expense) =>
    expense.shares.map((share, position) => ({ ...share, expenseId: expense.id, position })),
  );
  if (shares.length > 0) await tx.insert(expenseShares).values(shares);
}
