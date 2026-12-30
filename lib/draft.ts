import { today } from './dates.ts';
import type { OpInput, OpOf } from './ops.ts';
import type { Entry } from './split.ts';
import type { DefaultSplit, Expense, Item, Repeat, Spent, SplitMethod } from './types.ts';

/** What the expense form starts from: a new expense, a saved one, or a change that was refused. */
export type Draft = {
  expenseId: string;
  baseRev: number;
  description: string;
  amount: number | null;
  category: string | null;
  date: string;
  note: string;
  method: SplitMethod;
  repeat: Repeat | null;
  items: Item[] | null;
  spent: Spent | null;
  payers: Entry[];
  entries: Entry[];
};

/** `split` is the group's own, if it has one that still fits. */
export function newDraft(myId: string, memberIds: string[], split: DefaultSplit | null = null): Draft {
  return {
    expenseId: crypto.randomUUID(),
    baseRev: 0,
    description: '',
    amount: null,
    category: null,
    date: today(),
    note: '',
    method: split?.method ?? 'equal',
    repeat: null,
    items: null,
    spent: null,
    payers: [{ memberId: myId, value: 0 }],
    entries:
      split?.entries.filter(({ value }) => value > 0) ??
      memberIds.map((memberId) => ({ memberId, value: 1 })),
  };
}

export function draftFromExpense(expense: Expense): Draft {
  return {
    ...expense,
    expenseId: expense.id,
    baseRev: expense.rev,
    repeat: expense.repeat ?? null,
    payers: expense.shares
      .filter((share) => share.paid > 0)
      .map((share) => ({ memberId: share.memberId, value: share.paid })),
    entries: expense.shares.flatMap((share) =>
      share.input === null ? [] : [{ memberId: share.memberId, value: share.input }],
    ),
  };
}

/** These still make sense with fewer people. The others would no longer add up. */
const FITS_FEWER = new Set<SplitMethod>(['equal', 'shares', 'adjust']);

/** A new expense like an earlier one, dated today. Whoever has left the group since is not on it. */
export function draftFromCopy(expense: Expense, myId: string, memberIds: string[]): Draft {
  const before = draftFromExpense(expense);
  const fresh = newDraft(myId, memberIds);
  const stillHere = ({ memberId }: Entry) => memberIds.includes(memberId);
  const { description, amount, category, spent, method, items } = before;
  const payers = before.payers.every(stillHere) ? before.payers : fresh.payers;
  const copy = { ...fresh, description, amount, category, spent, payers };

  const entries = before.entries.filter(stillHere);
  if (entries.length === 0) return copy;
  if (entries.length === before.entries.length || FITS_FEWER.has(method)) {
    return { ...copy, method, items, entries };
  }
  return { ...copy, entries: entries.map(({ memberId }) => ({ memberId, value: 1 })) };
}

/** Enters a refused change again: on top of the newest version, or as a new expense if it is gone. */
export function draftFromRefused(op: OpOf<'expense.save'>, current: Expense | undefined): Draft {
  const usable = current && !current.deleted;
  return {
    ...op,
    repeat: op.repeat ?? null,
    expenseId: usable ? op.expenseId : crypto.randomUUID(),
    baseRev: usable ? current.rev : 0,
  };
}

type Payment = { groupId: string; expenseId: string; from: string; to: string; amount: number; date: string };

/**
 * A payment as the settle form saves it. The form shows only part of it, so an edit keeps the rest: an
 * imported one has a name, a note, and perhaps another currency.
 */
export function paymentOp({ from, to, amount, ...target }: Payment, before?: Expense): OpInput {
  const equal = before?.method === 'equal';
  return {
    type: 'expense.save',
    ...target,
    baseRev: before?.rev ?? 0,
    kind: 'payment',
    description: before?.description ?? 'Payment',
    amount,
    category: (before?.category ?? 'other') as OpOf<'expense.save'>['category'],
    note: before?.note ?? '',
    method: equal ? 'equal' : 'exact',
    repeat: null,
    items: null,
    // What was paid in the other currency no longer fits a new amount.
    spent: (before?.amount === amount ? before.spent : null) as OpOf<'expense.save'>['spent'],
    payers: [{ memberId: from, value: amount }],
    entries: [{ memberId: to, value: equal ? 1 : amount }],
  };
}
