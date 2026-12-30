import assert from 'node:assert/strict';
import { test } from 'node:test';
import { netBalances } from './balances.ts';
import { groupToCsv } from './export.ts';
import { findCopies, guessMatches, importIntoOps, type IntoChoices, undoOps } from './import-into.ts';
import { opSchema } from './ops.ts';
import { previewImport, readSplitwise, type SplitwiseFile } from './splitwise.ts';
import type { Group, Member, User } from './types.ts';

const asha: User = { id: 'user_asha', name: 'Asha Rao', imageUrl: null };
const HEAD = 'Date,Description,Category,Cost,Currency,Asha Rao,Ravi K,Meera\n\n';
const DINNER = '2026-12-01,Dinner,Dining out,300.00,INR,200.00,-100.00,-100.00\n';
const CAB = '2026-12-02,Cab,Taxi,100.00,INR,-50.00,50.00,0.00\n';

const member = (name: string, change: Partial<Member> = {}): Member => ({
  id: crypto.randomUUID(),
  name,
  userId: null,
  imageUrl: null,
  upi: null,
  removed: false,
  archived: false,
  ...change,
});

const goa = (): Group => ({
  id: crypto.randomUUID(),
  name: 'Goa',
  icon: '🏖️',
  currency: 'INR',
  simplify: true,
  ownerId: asha.id,
  defaultSplit: null,
  budget: null,
  inviteCode: null,
  version: 1,
  members: [member('Asha', { userId: asha.id }), member('Ravi Kumar')],
  expenses: [],
});

function add(file: SplitwiseFile, group: Group, change: Partial<IntoChoices> = {}) {
  const leftOut = new Set(findCopies(file, group));
  const ops = importIntoOps(file, group, {
    matches: guessMatches(file, group),
    leftOut,
    rates: {},
    ...change,
  });
  for (const op of ops) {
    const at = new Date().toISOString();
    assert.ok(opSchema.safeParse({ ...op, id: crypto.randomUUID(), at }).success, 'the server can read it');
  }
  const after = previewImport(ops, asha, group);
  assert.ok(after);
  return { ops, after };
}

const balances = (group: Group) =>
  Object.fromEntries(group.members.map(({ id, name }) => [name, netBalances(group).get(id)]));

test('people are matched to the group, and only the missing one is added', () => {
  const { after } = add(readSplitwise(HEAD + DINNER + CAB), goa());
  assert.deepEqual(balances(after), { Asha: 15000, 'Ravi Kumar': -5000, Meera: -10000 });
});

test('it adds to the balances that are there', () => {
  const first = add(readSplitwise(HEAD + DINNER), goa()).after;
  const { after } = add(readSplitwise(HEAD + CAB), first);
  assert.equal(after.expenses.length, 2);
  assert.deepEqual(balances(after), { Asha: 15000, 'Ravi Kumar': -5000, Meera: -10000 });
});

test('the same file twice adds nothing, and a newer one adds only what is new', () => {
  const { after } = add(readSplitwise(HEAD + DINNER), goa());
  assert.throws(() => add(readSplitwise(HEAD + DINNER), after), /already in the group/);
  const newer = add(readSplitwise(HEAD + DINNER + CAB), after);
  assert.deepEqual(
    newer.ops.map((op) => op.type === 'expense.save' && op.description),
    ['Cab'],
  );
});

test('each expense accounts for one row, and deleted ones for none', () => {
  const { after } = add(readSplitwise(HEAD + CAB), goa());
  const twice = readSplitwise(HEAD + CAB + CAB);
  assert.deepEqual(findCopies(twice, after), [0]);
  const deleted = { ...after, expenses: after.expenses.map((item) => ({ ...item, deleted: true })) };
  assert.deepEqual(findCopies(twice, deleted), []);
});

test('someone whose rows are all left out is not added', () => {
  const file = readSplitwise(HEAD + DINNER + CAB);
  const { after } = add(file, goa(), { leftOut: new Set([0]) });
  assert.deepEqual(Object.keys(balances(after)), ['Asha', 'Ravi Kumar']);
});

test('names are only guessed when one person fits', () => {
  const file = readSplitwise(HEAD.replace('Meera', 'Ravi S') + DINNER);
  const group = goa();
  assert.deepEqual(guessMatches(file, group), [group.members[0]?.id, null, null]);
});

test('two people can’t be the same one, and a new person can share a name', () => {
  const file = readSplitwise(HEAD + DINNER);
  const group = goa();
  const [mine = null, ravi = null] = group.members.map((item) => item.id);
  assert.throws(() => add(file, group, { matches: [mine, ravi, ravi] }), /set to Ravi Kumar/);
  group.members.push(member('Meera'));
  const { after } = add(file, group, { matches: [mine, ravi, null] });
  assert.equal(after.members.at(-1)?.name, 'Meera 2');
});

test('another currency is converted, and still recognised the second time', () => {
  const file = readSplitwise(`${HEAD}2026-12-03,Taxi,Taxi,10.00,USD,5.00,-5.00,0.00\n`);
  assert.throws(() => add(file, goa()), /Enter what 1 USD is worth/);
  const { after } = add(file, goa(), { rates: { USD: 80 } });
  assert.deepEqual(balances(after), { Asha: 40000, 'Ravi Kumar': -40000 });
  assert.deepEqual(findCopies(file, after), [0]);
});

test('undoing puts every balance back and removes the people it added', () => {
  const start = add(readSplitwise(HEAD + CAB), goa()).after;
  const { ops, after } = add(readSplitwise(HEAD + DINNER), start);
  const undone = previewImport(undoOps(ops), asha, after);
  assert.ok(undone);
  assert.deepEqual(balances({ ...undone, members: undone.members.filter((item) => !item.removed) }), {
    Asha: -5000,
    'Ravi Kumar': 5000,
  });
});

test('a group downloaded from here goes into another one', () => {
  const first = add(readSplitwise(HEAD + DINNER + CAB), goa()).after;
  first.members = first.members.map((item) => (item.name === 'Meera' ? { ...item, name: '=Meera' } : item));
  first.expenses = first.expenses.map((item) => ({
    ...item,
    description: `-${item.description}, big`,
    note: item.description === 'Cab' ? 'Late, "surge"\nprice' : '',
  }));
  const file = readSplitwise(`\uFEFF${groupToCsv(first)}`);
  assert.equal(file.matches, true);
  assert.deepEqual(file.people, ['Asha', 'Ravi Kumar', '=Meera']);
  const { after } = add(file, goa());
  assert.deepEqual(balances(after), { Asha: 15000, 'Ravi Kumar': -5000, '=Meera': -10000 });
  assert.deepEqual(
    after.expenses.map(({ description, category, note, method }) => [description, category, note, method]),
    [
      ['-Dinner, big', 'eating-out', '', 'equal'],
      ['-Cab, big', 'taxi', 'Late, "surge"\nprice', 'equal'],
    ],
  );
  assert.deepEqual(findCopies(file, first), [0, 1]);
});
