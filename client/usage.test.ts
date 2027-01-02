import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eventOf } from './usage.ts';

const groupId = crypto.randomUUID();
const name = (change: object) => eventOf(change as Parameters<typeof eventOf>[0]);

test('a change is counted by its kind, without anything from it', () => {
  const expense = { type: 'expense.save', groupId, kind: 'expense', baseRev: 0, description: 'Dinner' };
  assert.equal(name(expense), 'expense_add');
  assert.equal(name({ ...expense, baseRev: 3 }), 'expense_edit');
  assert.equal(name({ ...expense, kind: 'payment' }), 'payment_add');
  assert.equal(name({ type: 'member.setUpi', groupId, upi: 'asha@bank' }), 'member_set_upi');
});
