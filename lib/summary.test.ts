import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildShares } from './split.ts';
import { summarize } from './summary.ts';
import type { Expense, Group } from './types.ts';

const expense = (date: string, amount: number, payer: string, people: string[], change = {}): Expense => ({
  id: crypto.randomUUID(),
  kind: 'expense',
  description: 'Dinner',
  amount,
  category: 'eating-out',
  date,
  note: '',
  method: 'equal',
  shares: buildShares(
    amount,
    'equal',
    [{ memberId: payer, value: amount }],
    people.map((memberId) => ({ memberId, value: 1 })),
  ),
  items: null,
  spent: null,
  photoId: null,
  events: [],
  repeat: null,
  repeatDay: 1,
  rev: 1,
  createdBy: payer,
  createdAt: '',
  updatedBy: payer,
  updatedAt: '',
  deleted: false,
  ...change,
});
const goa = (expenses: Expense[]): Group => ({
  id: 'g',
  name: 'Goa',
  icon: '🏖️',
  currency: 'INR',
  simplify: true,
  defaultSplit: null,
  budget: null,
  ownerId: 'u',
  inviteCode: null,
  version: 1,
  members: ['Asha', 'Ravi', 'Meera', 'Dev'].map((name) => ({
    id: name[0] ?? '',
    name,
    userId: null,
    imageUrl: null,
    upi: null,
    removed: false,
    archived: false,
  })),
  expenses,
});

test('a summary has the total, everyone’s share and what is left to pay', () => {
  const summary = summarize(
    goa([
      expense('2026-12-27', 900, 'A', ['A', 'R', 'M']),
      expense('2026-12-24', 600, 'R', ['A', 'R']),
      expense('2026-12-30', 300, 'M', ['A'], { kind: 'payment' }),
      expense('2026-12-31', 5000, 'A', ['D'], { deleted: true }),
    ]),
  );
  assert.deepEqual(summary, {
    total: 1500,
    from: '2026-12-24',
    to: '2026-12-27',
    shares: [
      { name: 'Asha', amount: 600 },
      { name: 'Ravi', amount: 600 },
      { name: 'Meera', amount: 300 },
    ],
    payments: [],
  });
});

test('there is none before anything was spent', () => {
  assert.equal(summarize(goa([])), null);
  assert.equal(summarize(goa([expense('2026-12-30', 300, 'M', ['A'], { kind: 'payment' })])), null);
});
