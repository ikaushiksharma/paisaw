import assert from 'node:assert/strict';
import { test } from 'node:test';
import { categoryTotals, netBalances, transfers } from './balances.ts';
import { suggestCategory } from './categories.ts';
import { formatMoney, parseDecimal, toDecimal } from './money.ts';
import { buildShares, divide, splitAmount } from './split.ts';
import type { Expense, Group, SplitMethod } from './types.ts';

const entries = (...values: number[]) =>
  values.map((value, index) => ({ memberId: 'abcdef'[index] ?? '?', value }));
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

function expense(amount: number, method: SplitMethod, payers: number[], split: number[]): Expense {
  const paid = entries(...payers).filter((payer) => payer.value > 0);
  return {
    id: crypto.randomUUID(),
    kind: 'expense',
    description: 'Test',
    amount,
    category: 'other',
    date: '2026-12-28',
    note: '',
    method,
    shares: buildShares(amount, method, paid, entries(...split)),
    items: null,
    spent: null,
    photoId: null,
    events: [],
    repeat: null,
    repeatDay: 1,
    rev: 1,
    createdBy: 'a',
    createdAt: '',
    updatedBy: 'a',
    updatedAt: '',
    deleted: false,
  };
}

function group(expenses: Expense[], simplify = true): Group {
  return {
    id: 'g',
    name: 'Trip',
    icon: '🏖️',
    currency: 'INR',
    simplify,
    ownerId: 'u',
    defaultSplit: null,
    budget: null,
    inviteCode: null,
    version: 1,
    members: ['a', 'b', 'c', 'd'].map((id) => ({
      id,
      name: id,
      userId: null,
      imageUrl: null,
      upi: null,
      removed: false,
      archived: false,
    })),
    expenses,
  };
}

test('the examples in the PRD', () => {
  assert.deepEqual(splitAmount(100000, 'equal', entries(1, 1, 1)), [33334, 33333, 33333]);
  assert.deepEqual(splitAmount(100000, 'exact', entries(50000, 30000, 20000)), [50000, 30000, 20000]);
  assert.deepEqual(splitAmount(100000, 'percent', entries(5000, 3000, 2000)), [50000, 30000, 20000]);
  assert.deepEqual(splitAmount(100000, 'shares', entries(200, 100, 100)), [50000, 25000, 25000]);
  assert.deepEqual(splitAmount(100000, 'adjust', entries(10000, 0, 0)), [40000, 30000, 30000]);
});

test('dividing never loses or invents money', () => {
  for (let round = 0; round < 2000; round += 1) {
    const total = Math.floor(Math.random() * 1e11);
    const weights = Array.from({ length: 1 + (round % 9) }, () => 1 + Math.floor(Math.random() * 1e6));
    const parts = divide(total, weights);
    assert.equal(sum(parts), total);
    assert.ok(parts.every((part) => part >= 0));
  }
});

test('splits that do not add up are refused', () => {
  assert.throws(() => splitAmount(1000, 'exact', entries(500, 499)), /add up to the total/);
  assert.throws(() => splitAmount(1000, 'percent', entries(5000, 4999)), /100%/);
  assert.throws(() => splitAmount(1000, 'shares', entries(0, 0)), /at least one/);
  assert.throws(() => splitAmount(1000, 'adjust', entries(1001, 0)), /more than the total/);
  assert.throws(() => splitAmount(1000, 'adjust', entries(-900, 500)), /below zero/);
  assert.throws(() => splitAmount(1000, 'shares', entries(-1, 3)), /negative/);
  assert.throws(() => splitAmount(1000, 'equal', []), /at least one person/);
  assert.throws(() => buildShares(1000, 'equal', entries(999), entries(1, 1)), /people paid/);
});

test('several people can pay for one expense', () => {
  const balances = netBalances(group([expense(90000, 'equal', [60000, 30000], [1, 1, 1])]));
  assert.deepEqual([...balances.values()], [30000, 0, -30000, 0]);
});

test('simplify debts: A owes B, B owes C becomes A pays C', () => {
  const chain = [expense(2000, 'exact', [0, 2000], [2000]), expense(2000, 'exact', [0, 0, 2000], [0, 2000])];
  assert.deepEqual(transfers(group(chain)), [{ from: 'a', to: 'c', amount: 2000 }]);
  assert.equal(transfers(group(chain, false)).length, 2);
});

test('payments always settle everyone, simplified or not', () => {
  for (let round = 0; round < 300; round += 1) {
    const expenses = Array.from({ length: 12 }, () => {
      const amount = 4 + Math.floor(Math.random() * 1e6);
      const first = Math.floor(Math.random() * amount);
      return expense(amount, 'equal', [first, 0, amount - first], [1, 1, 1, 1]);
    });
    for (const simplify of [true, false]) {
      const data = group(expenses, simplify);
      const net = netBalances(data);
      assert.equal(sum([...net.values()]), 0);
      const plan = transfers(data);
      if (simplify) assert.ok(plan.length <= 3);
      for (const { from, to, amount } of plan) {
        assert.ok(amount > 0);
        net.set(from, (net.get(from) ?? 0) + amount);
        net.set(to, (net.get(to) ?? 0) - amount);
      }
      assert.ok([...net.values()].every((value) => value === 0));
    }
  }
});

test('deleted expenses and payments do not count as spending', () => {
  const paid = { ...expense(500, 'exact', [500], [0, 500]), kind: 'payment' as const };
  const removed = { ...expense(900, 'equal', [900], [1, 1]), deleted: true };
  const data = group([expense(1000, 'equal', [1000], [1, 1]), paid, removed]);
  assert.deepEqual(categoryTotals(data, 'b'), [{ category: 'other', total: 1000, mine: 500 }]);
  assert.equal(netBalances(data).get('b'), -1000);
});

test('amounts are read as text, without rounding errors', () => {
  assert.equal(parseDecimal('1,250.5', 2), 125050);
  assert.equal(parseDecimal('0.29', 2), 29);
  assert.equal(parseDecimal('-40', 2), -4000);
  assert.equal(parseDecimal('.5', 2), 50);
  for (const bad of ['', '.', '-', '1.234', 'abc', '1e5', '9'.repeat(20)])
    assert.equal(parseDecimal(bad, 2), null);
  assert.equal(parseDecimal('1.5', 0), null);
  assert.equal(toDecimal(125050, 2), '1250.5');
  assert.equal(formatMoney(12345600, 'INR'), '₹1,23,456');
  assert.equal(formatMoney(1050, 'INR'), '₹10.50');
  assert.equal(formatMoney(1050, 'JPY').replaceAll(/[^\d,]/g, ''), '1,050');
});

test('categories are suggested from whole words', () => {
  assert.equal(suggestCategory('Uber to airport'), 'taxi');
  assert.equal(suggestCategory('Team dinner!'), 'eating-out');
  assert.equal(suggestCategory('Barber'), null);
});
