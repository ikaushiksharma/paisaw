import assert from 'node:assert/strict';
import { test } from 'node:test';
import { today } from './dates.ts';
import { draftFromCopy } from './draft.ts';
import type { Entry } from './split.ts';
import { buildShares } from './split.ts';
import type { Expense, SplitMethod } from './types.ts';

const expense = (method: SplitMethod, payers: Entry[], entries: Entry[]): Expense => ({
  id: 'old',
  kind: 'expense',
  description: 'Cab',
  amount: 1000,
  category: 'taxi',
  date: '2026-01-05',
  note: 'To the airport',
  method,
  shares: buildShares(1000, method, payers, entries),
  items: null,
  spent: null,
  photoId: null,
  events: [{ id: 'e', memberId: 'a', at: '2026-01-05T10:00:00.000Z', kind: 'comment', text: 'Late' }],
  repeat: 'week',
  repeatDay: 5,
  rev: 4,
  createdBy: 'a',
  createdAt: '2026-01-05T10:00:00.000Z',
  updatedBy: 'a',
  updatedAt: '2026-01-05T10:00:00.000Z',
  deleted: false,
});
const entry = (memberId: string, value: number) => ({ memberId, value });

test('a duplicate has the same people, split, amount and category, and is otherwise new', () => {
  const entries = [entry('a', 70_00), entry('b', 30_00)];
  const copy = draftFromCopy(expense('percent', [entry('b', 1000)], entries), 'a', ['a', 'b', 'c']);
  assert.deepEqual(
    [copy.description, copy.amount, copy.category, copy.method],
    ['Cab', 1000, 'taxi', 'percent'],
  );
  assert.deepEqual([copy.payers, copy.entries], [[entry('b', 1000)], entries]);
  assert.deepEqual([copy.date, copy.repeat, copy.note, copy.baseRev], [today(), null, '', 0]);
  assert.notEqual(copy.expenseId, 'old');
});

test('a duplicate leaves out whoever has left', () => {
  const paidByB = [entry('b', 1000)];
  const exact = [entry('a', 200), entry('b', 300), entry('c', 500)];
  const copy = draftFromCopy(expense('exact', paidByB, exact), 'a', ['a', 'c']);
  assert.equal(copy.method, 'equal', 'the amounts would no longer add up');
  assert.deepEqual(copy.entries, [entry('a', 1), entry('c', 1)]);
  assert.deepEqual(copy.payers, [entry('a', 0)], 'you paid, unless you say otherwise');

  const shares = [entry('a', 100), entry('b', 100), entry('c', 200)];
  const ratio = draftFromCopy(expense('shares', [entry('a', 1000)], shares), 'a', ['a', 'c']);
  assert.deepEqual([ratio.method, ratio.entries], ['shares', [entry('a', 100), entry('c', 200)]]);

  const gone = draftFromCopy(expense('equal', paidByB, [entry('b', 1)]), 'a', ['a', 'c']);
  assert.deepEqual(gone.entries, [entry('a', 1), entry('c', 1)], 'nobody on it is left');
});
