import assert from 'node:assert/strict';
import { test } from 'node:test';
import { groupToCsv } from './export.ts';
import { type Line, newLine, readLines } from './form.ts';
import { convert, rateBetween } from './rates.ts';
import { readReceipt } from './receipt.ts';
import { buildShares, itemEntries, RuleError } from './split.ts';
import type { Expense, Group } from './types.ts';

const owed = (amount: number, items: [number, string][]) =>
  Object.fromEntries(
    itemEntries(
      amount,
      items.map(([price, who]) => ({ name: '', amount: price, memberIds: [...who] })),
    ).map(({ memberId, value }) => [memberId, value]),
  );

test('a bill by items: each person pays for what they had', () => {
  assert.deepEqual(
    owed(60000, [
      [40000, 'ab'],
      [20000, 'c'],
    ]),
    { a: 20000, b: 20000, c: 20000 },
  );
  assert.deepEqual(owed(10000, [[10000, 'abc']]), { a: 3334, b: 3333, c: 3333 });
});

test('tax and discounts are shared in proportion, and always add up', () => {
  assert.deepEqual(
    owed(66000, [
      [40000, 'a'],
      [20000, 'b'],
    ]),
    { a: 44000, b: 22000 },
  );
  assert.deepEqual(
    owed(54000, [
      [40000, 'a'],
      [20000, 'b'],
    ]),
    { a: 36000, b: 18000 },
  );
  for (let total = 1; total < 3000; total += 37) {
    const shares = owed(total, [
      [333, 'abc'],
      [1001, 'bd'],
      [50, 'abcdefg'],
    ]);
    assert.equal(
      Object.values(shares).reduce((sum, value) => sum + value, 0),
      total,
    );
  }
});

const line = (name: string, price: string, memberIds: string[]): Line => newLine(memberIds, name, price);

test('lines that aren’t finished say what is missing', () => {
  assert.deepEqual(readLines([line('Dosa', '120.50', ['a']), line('', '', ['a'])], 'INR'), [
    { name: 'Dosa', amount: 12050, memberIds: ['a'] },
  ]);
  assert.throws(() => readLines([line('Dosa', '', ['a'])], 'INR'), /Enter a price for Dosa/);
  assert.throws(() => readLines([line('Dosa', '10', [])], 'INR'), /Choose who had Dosa/);
  assert.throws(() => itemEntries(100, []), RuleError);
});

test('amounts are converted between currencies with different decimals', () => {
  const rates = { date: '2026-12-27', perRupee: { INR: 1, EUR: 0.01, JPY: 1.6 } };
  assert.equal(rateBetween(rates, 'EUR', 'INR'), 100);
  assert.equal(rateBetween(rates, 'THB', 'INR'), null);
  assert.equal(convert(5025, 'EUR', 'INR', 100), 502500);
  assert.equal(convert(1600, 'JPY', 'INR', 0.625), 100000);
  assert.equal(convert(100000, 'INR', 'JPY', 1.6), 1600);
});

const BILL = `
SHREE KRISHNA CAFE
GSTIN 29ABCDE1234F1Z5   Tel 080 4123 4567
Bill No 1042   27/12/2026 20:14
Item            Qty  Rate   Amount
2 x Masala Dosa  2  120.00  240.00
Paneer Tikka     1  1,280.00  1,280.00
Filter Coffee    3  40 .00  120 .00
Sub Total                 1,640.00
CGST 2.5%                    41.00
SGST 2.5%                    41.00
Round off                     0.00
Grand Total            ₹ 1,722.00
Cash                      2,000.00
Change                      278.00
Thank you, visit again`;

test('a bill’s text gives its items and its total, and nothing else', () => {
  assert.deepEqual(readReceipt(BILL, 2), {
    total: 172200,
    items: [
      { name: 'Masala Dosa', amount: 24000 },
      { name: 'Paneer Tikka', amount: 128000 },
      { name: 'Filter Coffee', amount: 12000 },
    ],
  });
  assert.deepEqual(readReceipt('nothing to see', 2), { total: null, items: [] });
  const blurred =
    'Paneer Tikka 1 320-00\nCoffee 3 12.0500\nJamun 2 160900\nSub Total 640.00\nSGSTN2055 21.00\nTotal 700.00';
  assert.deepEqual(
    readReceipt(blurred, 2).items,
    [
      { name: 'Paneer Tikka', amount: 32000 },
      { name: 'Coffee', amount: null },
      { name: 'Jamun', amount: null },
    ],
    'a price that can’t be read for sure is left for a person',
  );
  assert.equal(readReceipt('Burger 200\nTotal 210\nTotal Savings 40', 2).total, 21000);
});

test('the spreadsheet adds up, and typed text can’t run as a formula', () => {
  const expense: Expense = {
    id: 'e',
    kind: 'expense',
    description: '=HYPERLINK("x"), dinner',
    amount: 10050,
    category: 'eating-out',
    date: '2026-12-28',
    note: '',
    method: 'equal',
    shares: buildShares(
      10050,
      'equal',
      [{ memberId: 'a', value: 10050 }],
      [
        { memberId: 'a', value: 1 },
        { memberId: 'b', value: 1 },
      ],
    ),
    items: null,
    spent: null,
    photoId: null,
    events: [],
    repeat: null,
    repeatDay: 28,
    rev: 1,
    createdBy: 'a',
    createdAt: '',
    updatedBy: 'a',
    updatedAt: '',
    deleted: false,
  };
  const person = { userId: null, imageUrl: null, upi: null, removed: false, archived: false };
  const group: Group = {
    id: 'g',
    name: 'Trip',
    icon: '🏖️',
    currency: 'INR',
    simplify: true,
    ownerId: 'a',
    defaultSplit: null,
    budget: null,
    inviteCode: null,
    version: 1,
    members: [
      { id: 'a', name: 'Asha', ...person },
      { id: 'b', name: 'Ravi', ...person },
    ],
    expenses: [expense, { ...expense, id: 'x', deleted: true }],
  };
  assert.deepEqual(groupToCsv(group).split('\r\n'), [
    'Date,Item,Category,Amount,Currency,Asha,Ravi,Note',
    `2026-12-28,"'=HYPERLINK(""x""), dinner",Eating out,100.5,INR,50.25,-50.25,`,
    ',Balance,,,INR,50.25,-50.25,',
  ]);
});
