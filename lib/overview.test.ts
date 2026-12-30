import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dayLabel } from './dates.ts';
import { mainCurrency, monthlySpending, upcoming } from './insights.ts';
import { friendBalances, latestExpenses, myBalance, suggestItems } from './overview.ts';
import { buildShares } from './split.ts';
import type { Expense, Group, Member } from './types.ts';

const person = (id: string, name: string, userId: string | null): Member => ({
  id,
  name,
  userId,
  imageUrl: null,
  upi: null,
  removed: false,
  archived: false,
});

function expense(description: string, payer: string, others: string[], amount: number): Expense {
  const entries = others.map((memberId) => ({ memberId, value: 1 }));
  return {
    id: crypto.randomUUID(),
    kind: 'expense',
    description,
    amount,
    category: 'other',
    date: '2026-12-28',
    note: '',
    method: 'equal',
    shares: buildShares(amount, 'equal', [{ memberId: payer, value: amount }], entries),
    items: null,
    spent: null,
    photoId: null,
    events: [],
    repeat: null,
    repeatDay: 28,
    rev: 1,
    createdBy: payer,
    createdAt: description,
    updatedBy: payer,
    updatedAt: '',
    deleted: false,
  };
}

function group(id: string, members: Member[], expenses: Expense[], currency = 'INR'): Group {
  // Direct debts, so that simplifying doesn't move them to someone else.
  const rest = {
    icon: '🏠',
    simplify: false,
    ownerId: 'me',
    inviteCode: null,
    version: 1,
    defaultSplit: null,
    budget: null,
  };
  return { id, name: id, currency, members, expenses, ...rest };
}

const flat = group(
  'Flat',
  [person('f1', 'Me', 'me'), person('f2', 'Ravi', 'ravi'), person('f3', 'Asha', null)],
  [expense('a', 'f1', ['f2'], 500), expense('b', 'f1', ['f3'], 200)],
);
const trip = group(
  'Trip',
  [person('t1', 'Me', 'me'), person('t2', 'Ravi K', 'ravi'), person('t3', 'Asha', null)],
  [expense('c', 't2', ['t1'], 300), expense('d', 't1', ['t3'], 100)],
);

test('a friend’s balance is added up over groups', () => {
  const friends = friendBalances([flat, trip], 'me');
  const ravi = friends.find((friend) => friend.member.userId === 'ravi');
  assert.equal(ravi?.amount, 200);
  assert.deepEqual(
    ravi?.groups.map((item) => item.name),
    ['Flat', 'Trip'],
  );
});

test('two people with the same name who haven’t joined stay apart', () => {
  const ashas = friendBalances([flat, trip], 'me').filter((friend) => friend.member.name === 'Asha');
  assert.deepEqual(
    ashas.map((friend) => friend.amount),
    [200, 100],
  );
});

test('different currencies are never added together', () => {
  const abroad = { ...trip, id: 'Bali', currency: 'IDR' };
  const ravi = friendBalances([flat, abroad], 'me').filter((friend) => friend.member.userId === 'ravi');
  assert.deepEqual(
    ravi.map((friend) => [friend.currency, friend.amount]),
    [
      ['INR', 500],
      ['IDR', -300],
    ],
  );
});

test('the people list adds up to the same total as the groups, simplified or not', () => {
  for (const simplify of [true, false]) {
    const groups = [flat, trip].map((item) => ({ ...item, simplify }));
    const fromPeople = friendBalances(groups, 'me').reduce((sum, friend) => sum + friend.amount, 0);
    const fromGroups = groups.reduce((sum, item) => sum + myBalance(item, 'me'), 0);
    assert.equal(fromPeople, fromGroups);
  }
});

test('the newest expenses come first, without deleted ones', () => {
  const deleted = { ...expense('z', 'f1', ['f2'], 100), deleted: true };
  const groups = [{ ...flat, expenses: [...flat.expenses, deleted] }, trip];
  assert.deepEqual(
    latestExpenses(groups, 3).map((item) => item.expense.description),
    ['d', 'c', 'b'],
  );
});

test('items added often are suggested before the usual ones', () => {
  const milk = { ...expense('Milk', 'f1', ['f2'], 60), category: 'groceries' };
  const names = suggestItems({ ...flat, expenses: [milk, { ...milk, id: 'again' }] }).map(
    (item) => item.description,
  );
  assert.deepEqual(names, ['Milk', 'Dinner', 'Taxi', 'Fuel']);
});

test('days read naturally', () => {
  const now = new Date(2027, 0, 1, 9);
  assert.equal(dayLabel('2027-01-01', now), 'Today');
  assert.equal(dayLabel('2026-12-31', now), 'Yesterday');
  assert.match(dayLabel('2027-01-09', now), /^Sat,? 9 Jan$/);
  assert.match(dayLabel('2026-12-05', now), /2026/);
});

test('spending counts only your share, by month and kind, without payments or deleted expenses', () => {
  const dinner = { ...expense('Dinner', 'f1', ['f1', 'f2'], 300), category: 'eating-out' };
  const home = group('Flat', flat.members, [
    dinner,
    { ...dinner, date: '2026-10-31' },
    { ...dinner, date: '2025-12-28' },
    { ...dinner, deleted: true },
    { ...dinner, kind: 'payment' },
    expense('Not mine', 'f2', ['f3'], 900),
  ]);
  const abroad = group('Abroad', flat.members, [dinner], 'USD');
  const months = monthlySpending([home, abroad], 'me', 'INR', '2027-01-15', 4);
  assert.deepEqual(
    months.map(({ id, total }) => [id, total]),
    [
      ['2026-10', 150],
      ['2026-11', 0],
      ['2026-12', 150],
      ['2027-01', 0],
    ],
  );
  assert.deepEqual(months[2]?.kinds, [{ id: 'food', label: 'Food and drinks', total: 150 }]);
  assert.equal(mainCurrency([home, abroad]), 'INR');
});

test('what repeats is listed by the day it is due next', () => {
  const rent: Expense = { ...expense('Rent', 'f1', ['f2'], 100), repeat: 'month', repeatDay: 28 };
  const cook: Expense = { ...expense('Cook', 'f1', ['f2'], 100), repeat: 'week' };
  const home = group('Flat', flat.members, [
    rent,
    cook,
    { ...cook, deleted: true },
    expense('a', 'f1', ['f2'], 1),
  ]);
  assert.deepEqual(
    upcoming([home]).map((item) => [item.expense.description, item.date]),
    [
      ['Cook', '2027-01-04'],
      ['Rent', '2027-01-28'],
    ],
  );
});
