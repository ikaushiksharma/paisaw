import assert from 'node:assert/strict';
import { after, beforeEach, test } from 'node:test';
import { sql } from 'drizzle-orm';
import { openLocalDb } from '../db/local.ts';
import { users } from '../db/schema.ts';
import { applyOp } from '../lib/apply.ts';
import { netBalances } from '../lib/balances.ts';
import { paymentOp } from '../lib/draft.ts';
import type { Op, OpInput, OpOf } from '../lib/ops.ts';
import type { Group, User } from '../lib/types.ts';
import { acceptInvite, readInvite } from './invites.ts';
import { addDueExpenses } from './repeat.ts';
import { sync } from './sync.ts';

const asha: User = { id: 'user_asha', name: 'Asha', imageUrl: null };
const ravi: User = { id: 'user_ravi', name: 'Ravi', imageUrl: null };
const stranger: User = { id: 'user_stranger', name: 'Stranger', imageUrl: null };

const groupId = crypto.randomUUID();
const ashaId = crypto.randomUUID();
const raviId = crypto.randomUUID();
const db = await openLocalDb();
after(() => db.$client.close());

const op = (input: OpInput) => ({ ...input, id: crypto.randomUUID(), at: new Date().toISOString() });

async function send(user: User, ...ops: unknown[]): Promise<(string | null)[]> {
  const { results } = await sync(db, user, { ops, known: {} });
  return results.map((result) => result.error);
}

async function read(user: User): Promise<Group> {
  const { changed } = await sync(db, user, { ops: [], known: {} });
  assert.ok(changed[0]);
  return changed[0];
}

const dinner = (expenseId: string, change: Partial<OpOf<'expense.save'>> = {}) =>
  op({
    type: 'expense.save',
    groupId,
    expenseId,
    baseRev: 0,
    kind: 'expense',
    description: 'Dinner',
    amount: 1001,
    category: 'eating-out',
    date: '2026-12-28',
    note: '',
    method: 'equal',
    repeat: null,
    items: null,
    spent: null,
    payers: [{ memberId: ashaId, value: 1001 }],
    entries: [
      { memberId: ashaId, value: 1 },
      { memberId: raviId, value: 1 },
    ],
    ...change,
  });

beforeEach(async () => {
  await db.execute(sql`truncate users, groups, members, expenses, expense_shares, applied_ops cascade`);
  await db
    .insert(users)
    .values([asha, ravi, stranger].map((user) => ({ ...user, email: `${user.id}@example.com` })));
  const errors = await send(
    asha,
    op({ type: 'group.create', groupId, name: 'Goa', icon: '🏖️', currency: 'INR', memberId: ashaId }),
    op({ type: 'member.add', groupId, memberId: raviId, name: 'Ravi', userId: null }),
  );
  assert.deepEqual(errors, [null, null]);
});

async function raviJoins(): Promise<void> {
  const { inviteCode } = await read(asha);
  assert.ok(inviteCode);
  await acceptInvite(db, ravi, inviteCode, raviId);
}

test('two people see the same expense and balances', async () => {
  await raviJoins();
  assert.deepEqual(await send(asha, dinner(crypto.randomUUID())), [null]);
  for (const user of [asha, ravi]) {
    const group = await read(user);
    assert.equal(group.expenses.length, 1);
    assert.equal(netBalances(group).get(ashaId), 500);
    assert.equal(netBalances(group).get(raviId), -500);
  }
});

test('sending the same change twice saves it once', async () => {
  const change = dinner(crypto.randomUUID());
  assert.deepEqual(await send(asha, change, change), [null, null]);
  assert.deepEqual(await send(asha, change), [null]);
  const group = await read(asha);
  assert.equal(group.expenses.length, 1);
  assert.equal(group.expenses[0]?.rev, 1);
});

test('an edit made against an old copy does not overwrite a newer one', async () => {
  await raviJoins();
  const id = crypto.randomUUID();
  await send(asha, dinner(id));
  assert.deepEqual(await send(ravi, dinner(id, { baseRev: 1, description: 'Ravi’s edit' })), [null]);
  const [error] = await send(asha, dinner(id, { baseRev: 1, description: 'Asha’s edit' }));
  assert.match(error ?? '', /Ravi changed this expense first/);
  assert.equal((await read(asha)).expenses[0]?.description, 'Ravi’s edit');
});

test('one refused change does not block the ones after it', async () => {
  const bad = dinner(crypto.randomUUID(), { payers: [{ memberId: ashaId, value: 5 }] });
  const errors = await send(asha, bad, { id: 'x', type: 'nonsense' }, dinner(crypto.randomUUID()));
  assert.match(errors[0] ?? '', /must add up/);
  assert.match(errors[1] ?? '', /could not be read/);
  assert.equal(errors[2], null);
  assert.equal((await read(asha)).expenses.length, 1);
});

test('someone outside the group can neither read nor change it', async () => {
  const id = crypto.randomUUID();
  await send(asha, dinner(id));
  const seen = await sync(db, stranger, { ops: [], known: { [groupId]: 0 } });
  assert.deepEqual([seen.groupIds, seen.changed], [[], []]);
  const attempts = [
    dinner(crypto.randomUUID()),
    op({ type: 'expense.delete', groupId, expenseId: id, baseRev: 1 }),
    op({ type: 'member.add', groupId, memberId: crypto.randomUUID(), name: 'Me', userId: stranger.id }),
    op({ type: 'group.delete', groupId }),
  ];
  for (const error of await send(stranger, ...attempts)) assert.match(error ?? '', /no longer in this group/);
});

test('an expense in another group can’t be changed through your own group', async () => {
  const id = crypto.randomUUID();
  await send(asha, dinner(id));
  const own = crypto.randomUUID();
  const me = crypto.randomUUID();
  const errors = await send(
    stranger,
    op({ type: 'group.create', groupId: own, name: 'Mine', icon: '🏠', currency: 'INR', memberId: me }),
    op({ type: 'expense.delete', groupId: own, expenseId: id, baseRev: 1 }),
    dinner(id, {
      groupId: own,
      payers: [{ memberId: me, value: 1001 }],
      entries: [{ memberId: me, value: 1 }],
    }),
    op({ type: 'member.add', groupId: own, memberId: crypto.randomUUID(), name: 'Asha', userId: asha.id }),
  );
  assert.equal(errors[0], null);
  assert.ok(errors.slice(1).every((error) => error !== null));
  const [expense] = (await read(asha)).expenses;
  assert.equal(expense?.deleted, false);
  assert.equal(expense?.rev, 1);
});

test('only groups that changed are sent back', async () => {
  const { version } = await read(asha);
  const same = await sync(db, asha, { ops: [], known: { [groupId]: version } });
  assert.deepEqual([same.groupIds, same.changed], [[groupId], []]);
  await send(asha, dinner(crypto.randomUUID()));
  const later = await sync(db, asha, { ops: [], known: { [groupId]: version } });
  assert.equal(later.changed.length, 1);
});

test('a person with a balance can’t be removed until they settle', async () => {
  await raviJoins();
  await send(asha, dinner(crypto.randomUUID()));
  const remove = () => op({ type: 'member.remove', groupId, memberId: raviId });
  assert.match((await send(asha, remove()))[0] ?? '', /Settle/);
  const payment = dinner(crypto.randomUUID(), {
    kind: 'payment',
    description: 'Payment',
    amount: 500,
    method: 'exact',
    payers: [{ memberId: raviId, value: 500 }],
    entries: [{ memberId: ashaId, value: 500 }],
  });
  assert.deepEqual(await send(ravi, payment), [null]);
  assert.deepEqual(await send(asha, remove()), [null]);
  assert.deepEqual((await sync(db, ravi, { ops: [], known: {} })).groupIds, []);
});

test('deleting an expense changes the balance, and restoring brings it back', async () => {
  const expenseId = crypto.randomUUID();
  await send(asha, dinner(expenseId), op({ type: 'expense.delete', groupId, expenseId, baseRev: 1 }));
  assert.equal(netBalances(await read(asha)).get(ashaId), 0);
  await send(asha, op({ type: 'expense.restore', groupId, expenseId, baseRev: 2 }));
  assert.equal(netBalances(await read(asha)).get(ashaId), 500);
});

test('invites: one name, one person, and a reset link stops the old one', async () => {
  const { inviteCode } = await read(asha);
  assert.ok(inviteCode);
  assert.deepEqual((await readInvite(db, ravi, inviteCode)).unclaimed, [{ id: raviId, name: 'Ravi' }]);
  await acceptInvite(db, ravi, inviteCode, raviId);
  await acceptInvite(db, ravi, inviteCode, null);
  assert.equal((await read(ravi)).members.length, 2);
  await assert.rejects(acceptInvite(db, stranger, inviteCode, raviId), /already joined/);
  await send(asha, op({ type: 'group.resetInvite', groupId }));
  await assert.rejects(readInvite(db, stranger, inviteCode), /no longer works/);
});

test('only the owner can delete a group', async () => {
  await raviJoins();
  assert.match((await send(ravi, op({ type: 'group.delete', groupId })))[0] ?? '', /Only the person/);
  assert.deepEqual(await send(asha, op({ type: 'group.delete', groupId })), [null]);
  assert.deepEqual((await sync(db, ravi, { ops: [], known: {} })).groupIds, []);
});

const rent = (date: string, expenseId: string = crypto.randomUUID(), baseRev = 0) =>
  dinner(expenseId, { description: 'Rent', category: 'rent', date, repeat: 'month', baseRev });
const daysOf = (group: Group) =>
  group.expenses
    .toSorted((a, b) => a.date.localeCompare(b.date))
    .map(({ date, repeat }) => `${date}${repeat ? ' repeats' : ''}`);

test('a repeating expense is added on each due date, once, and only the newest repeats', async () => {
  await raviJoins();
  assert.deepEqual(await send(asha, rent('2099-01-31')), [null]);
  await Promise.all([addDueExpenses(db, asha, [], '2099-03-31'), addDueExpenses(db, ravi, [], '2099-03-31')]);
  await addDueExpenses(db, asha, [], '2099-03-31');
  const group = await read(asha);
  assert.deepEqual(daysOf(group), ['2099-01-31', '2099-02-28', '2099-03-31 repeats']);
  assert.equal(netBalances(group).get(ashaId), 1500);
});

test('an edit made offline before the next copy arrived can’t start a second series', async () => {
  await raviJoins();
  const expenseId = crypto.randomUUID();
  await send(asha, rent('2099-01-01', expenseId));
  await addDueExpenses(db, asha, [], '2099-02-01');
  const [error] = await send(ravi, rent('2099-01-01', expenseId, 1));
  assert.match(error ?? '', /changed this expense first/);
});

test('deleting the newest copy stops the series', async () => {
  const expenseId = crypto.randomUUID();
  await send(asha, rent('2099-01-01', expenseId));
  await send(asha, op({ type: 'expense.delete', groupId, expenseId, baseRev: 1 }));
  await addDueExpenses(db, asha, [], '2099-06-01');
  assert.equal((await read(asha)).expenses.length, 1);
});

test('only the person can change their own UPI ID, and it follows them to a new group', async () => {
  await raviJoins();
  const setUpi = (memberId: string, upi: string) => op({ type: 'member.setUpi', groupId, memberId, upi });
  const [error] = await send(asha, setUpi(raviId, 'thief@bank'));
  assert.match(error ?? '', /Only Ravi/);
  assert.deepEqual(await send(ravi, setUpi(raviId, 'ravi@okaxis')), [null]);
  const [bad] = await send(ravi, setUpi(raviId, 'not a upi id'));
  assert.ok(bad);

  const other = { groupId: crypto.randomUUID(), memberId: crypto.randomUUID() };
  await send(ravi, op({ type: 'group.create', ...other, name: 'Flat', icon: '🏠', currency: 'INR' }));
  const { changed } = await sync(db, ravi, { ops: [], known: {} });
  const created = changed.find((group) => group.id === other.groupId);
  assert.equal(created?.members[0]?.upi, 'ravi@okaxis');
});

test('a bill split by items is worked out on the server, whatever the browser says', async () => {
  const id = crypto.randomUUID();
  const items = [
    { name: 'Dosa', amount: 300, memberIds: [ashaId] },
    { name: 'Thali', amount: 600, memberIds: [raviId] },
  ];
  const wrong = [{ memberId: raviId, value: 1001 }];
  assert.deepEqual(await send(asha, dinner(id, { method: 'items', items, entries: wrong })), [null]);
  const [saved] = (await read(asha)).expenses;
  assert.deepEqual(saved?.items, items);
  assert.deepEqual(
    saved?.shares.map((share) => share.owed),
    [334, 667],
  );
});

const kinds = (item: { events: { kind: string }[] } | undefined) => item?.events.map((event) => event.kind);

test('edits, comments, deleting and restoring are kept in order', async () => {
  const id = crypto.randomUUID();
  await raviJoins();
  assert.deepEqual(await send(asha, dinner(id)), [null]);
  const comment = op({ type: 'comment.add', groupId, expenseId: id, text: 'Was this with dessert?' });
  assert.deepEqual(await send(ravi, comment, comment), [null, null]);
  const more = { baseRev: 1, amount: 2000, payers: [{ memberId: ashaId, value: 2000 }] };
  assert.deepEqual(await send(asha, dinner(id, more)), [null], 'a comment does not block an edit');
  let [saved] = (await read(ravi)).expenses;
  assert.deepEqual(kinds(saved), ['comment', 'edit']);
  assert.deepEqual(saved?.events[1]?.kind === 'edit' && saved.events[1].changes, [
    { field: 'amount', from: 1001, to: 2000 },
  ]);

  const remove = { type: 'comment.delete', groupId, expenseId: id, commentId: comment.id } as const;
  assert.match((await send(asha, op(remove)))[0] ?? '', /only delete your own/);
  assert.deepEqual(await send(ravi, op(remove)), [null]);
  await send(asha, op({ type: 'expense.delete', groupId, expenseId: id, baseRev: 2 }));
  assert.match(
    (await send(ravi, op({ type: 'comment.add', groupId, expenseId: id, text: 'Hm' })))[0] ?? '',
    /no longer exists/,
  );
  await send(ravi, op({ type: 'expense.restore', groupId, expenseId: id, baseRev: 3 }));
  [saved] = (await read(asha)).expenses;
  assert.deepEqual(kinds(saved), ['edit', 'delete', 'restore']);
});

test('what was paid in another currency is kept with the expense', async () => {
  const spent = { currency: 'EUR', amount: 10, rate: 100.1 } as const;
  assert.deepEqual(await send(asha, dinner(crypto.randomUUID(), { spent })), [null]);
  assert.deepEqual((await read(asha)).expenses[0]?.spent, spent);
  const same = { ...spent, currency: 'INR' } as const;
  assert.match((await send(asha, dinner(crypto.randomUUID(), { spent: same })))[0] ?? '', /other than/);
});

test('archiving is for one person, and can be taken back', async () => {
  await raviJoins();
  assert.deepEqual(await send(ravi, op({ type: 'group.archive', groupId, archived: true })), [null]);
  const archivedBy = async () =>
    (await read(asha)).members.filter((member) => member.archived).map((member) => member.name);
  assert.deepEqual(await archivedBy(), ['Ravi']);
  assert.deepEqual(await send(asha, dinner(crypto.randomUUID())), [null]);
  assert.deepEqual(await archivedBy(), ['Ravi']);
  assert.match(
    (await send(stranger, op({ type: 'group.archive', groupId, archived: true })))[0] ?? '',
    /no longer in this group/,
  );
  assert.deepEqual(await send(ravi, op({ type: 'group.archive', groupId, archived: false })), [null]);
  assert.deepEqual(await archivedBy(), []);
});

test('many changes together: the good ones count, the bad ones say why, in the order they were sent', async () => {
  const [first, second, bad] = [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()];
  const meera = crypto.randomUUID();
  const errors = await send(
    asha,
    dinner(first),
    { id: 'x', type: 'nonsense' },
    op({ type: 'member.add', groupId, memberId: meera, name: 'Meera', userId: null }),
    dinner(second, { description: 'With Meera', entries: [{ memberId: meera, value: 1 }] }),
    dinner(bad, { payers: [{ memberId: ashaId, value: 5 }] }),
    dinner(first, { baseRev: 1, description: 'Edited' }),
    op({ type: 'expense.delete', groupId, expenseId: second, baseRev: 1 }),
  );
  assert.deepEqual(
    errors.map((error) => error !== null),
    [false, true, false, false, true, false, false],
  );
  const group = await read(asha);
  const found = (id: string) => group.expenses.find((expense) => expense.id === id);
  assert.equal(found(first)?.description, 'Edited');
  assert.deepEqual(
    found(first)?.events.map((event) => event.kind),
    ['edit'],
  );
  assert.equal(found(second)?.deleted, true);
  assert.equal(found(bad), undefined);
  assert.equal(netBalances(group).get(meera), 0);
});

test('a refused change is checked again when it is sent again', async () => {
  const change = dinner(crypto.randomUUID(), { baseRev: 1 });
  assert.match((await send(asha, change))[0] ?? '', /no longer exists/);
  assert.match((await send(asha, change))[0] ?? '', /no longer exists/);
});

test('an expense can’t be written over one in another group, and the rest of the batch is saved', async () => {
  const [mine, other, raviOther] = [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()];
  await send(asha, dinner(mine));
  const theirs = { groupId: other, payers: [{ memberId: raviOther, value: 1001 }] };
  const entries = [{ memberId: raviOther, value: 1 }];
  const fine = crypto.randomUUID();
  const errors = await send(
    ravi,
    op({
      type: 'group.create',
      groupId: other,
      name: 'Other',
      icon: '🏠',
      currency: 'INR',
      memberId: raviOther,
    }),
    dinner(mine, { ...theirs, entries, description: 'Stolen' }),
    dinner(fine, { ...theirs, entries }),
  );
  assert.deepEqual(errors, [null, 'This change could not be saved.', null]);
  assert.equal((await read(asha)).expenses[0]?.description, 'Dinner');
  assert.deepEqual(
    (await read(ravi)).expenses.map((expense) => expense.id),
    [fine],
  );
});

test('nothing after deleting a group brings it back', async () => {
  const errors = await send(
    asha,
    op({ type: 'group.delete', groupId }),
    op({ type: 'group.create', groupId, name: 'Again', icon: '🏠', currency: 'INR', memberId: ashaId }),
  );
  assert.deepEqual(errors, [null, 'This group was deleted.']);
});

test('the person who made the group can’t be removed from it', async () => {
  await raviJoins();
  const remove = (memberId: string) => op({ type: 'member.remove', groupId, memberId });
  const refused = 'The person who made the group can’t be removed from it.';
  assert.deepEqual(await send(ravi, remove(ashaId)), [refused]);
  assert.deepEqual(await send(asha, remove(ashaId)), [refused]);
  assert.deepEqual(await send(ravi, remove(raviId)), [null], 'anyone else can still leave');
  assert.deepEqual(await send(asha, op({ type: 'group.delete', groupId })), [null]);
});

test('no one can be renamed to a name someone else has', async () => {
  const rename = (name: string) => op({ type: 'member.rename', groupId, memberId: raviId, name });
  assert.deepEqual(await send(asha, rename('asha')), ['There is already a asha in this group.']);
  assert.deepEqual(await send(asha, rename('RAVI'), rename('Ravi K')), [null, null], 'their own is fine');
  const meera = { type: 'member.add', groupId, memberId: crypto.randomUUID(), name: 'Ravi', userId: null };
  assert.deepEqual(await send(asha, op(meera as OpInput)), [null], 'a name that was given up is free');
});

test('undoing a deletion keeps the series, also when the date changes in between', async () => {
  const id = crypto.randomUUID();
  await send(asha, dinner(id, { date: '2099-01-01', repeat: 'month' }));
  const group = await read(asha);
  const repeatAfter = (deletedAt: string, restoredAt: string) => {
    const target = { groupId, expenseId: id };
    const gone = applyOp(group, op({ type: 'expense.delete', ...target, baseRev: 1 }) as Op, asha, deletedAt);
    const back = op({ type: 'expense.restore', ...target, baseRev: 2 }) as Op;
    return applyOp(gone, back, asha, restoredAt)?.expenses[0]?.repeat;
  };
  assert.equal(repeatAfter('2026-12-29T23:59:58.000Z', '2026-12-30T00:00:03.000Z'), 'month');
  assert.equal(repeatAfter('2026-12-29T10:00:00.000Z', '2026-12-31T10:00:00.000Z'), null);
});

test('editing a payment keeps what the form doesn’t show', async () => {
  const id = crypto.randomUUID();
  const spent = { currency: 'USD', amount: 100, rate: 83 } as const;
  const imported: Partial<OpOf<'expense.save'>> = {
    kind: 'payment',
    description: 'Paying back Goa',
    amount: 8300,
    category: 'other',
    note: 'Cash at the airport',
    spent,
    payers: [{ memberId: raviId, value: 8300 }],
    entries: [{ memberId: ashaId, value: 1 }],
  };
  assert.deepEqual(await send(asha, dinner(id, imported)), [null]);
  const load = async () => (await read(asha)).expenses.find((expense) => expense.id === id);
  const edit = async (change: { amount: number; date: string }) => {
    const target = { groupId, expenseId: id, from: raviId, to: ashaId };
    assert.deepEqual(await send(asha, op(paymentOp({ ...target, ...change }, await load()))), [null]);
    return load();
  };

  const same = await edit({ amount: 8300, date: '2026-12-28' });
  assert.deepEqual(same?.events, [], 'saving it unchanged changes nothing');
  const moved = await edit({ amount: 8300, date: '2026-12-27' });
  assert.deepEqual(
    [moved?.description, moved?.note, moved?.spent, moved?.date],
    ['Paying back Goa', 'Cash at the airport', spent, '2026-12-27'],
  );
  const more = await edit({ amount: 9000, date: '2026-12-27' });
  assert.deepEqual([more?.note, more?.spent, more?.amount], ['Cash at the airport', null, 9000]);
});

const setSplit = (split: OpOf<'group.setSplit'>['split']) => op({ type: 'group.setSplit', groupId, split });

test('a group’s own split is saved for everyone, and refused when it doesn’t add up', async () => {
  await raviJoins();
  const split = (value: number, method: 'percent' | 'shares' = 'percent', memberId = raviId) => ({
    method,
    entries: [
      { memberId: ashaId, value: 60_00 },
      { memberId, value },
    ],
  });
  const changed = 'The people in this group have changed. Try again.';
  assert.deepEqual(await send(ravi, setSplit(split(40_00))), [null]);
  assert.deepEqual((await read(asha)).defaultSplit, split(40_00));
  assert.deepEqual(await send(ravi, setSplit(split(30_00))), ['The percentages must add up to 100%.']);
  assert.deepEqual(await send(ravi, setSplit(split(1, 'shares', crypto.randomUUID()))), [changed]);
  assert.deepEqual(await send(asha, setSplit(split(1, 'shares', ashaId))), [changed], 'listed twice');
  assert.deepEqual((await read(asha)).defaultSplit, split(40_00), 'refused ones change nothing');
  assert.deepEqual(await send(asha, setSplit(null)), [null]);
  assert.equal((await read(asha)).defaultSplit, null);
});

const setBudget = (budget: number | null) => op({ type: 'group.setBudget', groupId, budget });

test('a budget is set, kept through other changes, and taken off again', async () => {
  assert.deepEqual(await send(asha, setBudget(50_000_00)), [null]);
  await send(asha, op({ type: 'group.update', groupId, name: 'Goa 2', icon: '🏖️', simplify: false }));
  assert.equal((await read(asha)).budget, 50_000_00);
  assert.deepEqual(await send(asha, setBudget(0)), ['This change could not be read.']);
  assert.deepEqual(await send(asha, setBudget(null)), [null]);
  assert.equal((await read(asha)).budget, null);
});
