import assert from 'node:assert/strict';
import { after, beforeEach, test } from 'node:test';
import { sql } from 'drizzle-orm';
import { openLocalDb } from '../db/local.ts';
import { expenseEvents, expenses, expenseShares, groups, members, sessions, users } from '../db/schema.ts';
import { netBalances } from '../lib/balances.ts';
import type { OpInput } from '../lib/ops.ts';
import type { User } from '../lib/types.ts';
import { deleteAccount } from './account.ts';
import { acceptInvite, readInvite } from './invites.ts';
import { sync } from './sync.ts';

const asha: User = { id: 'user_asha', name: 'Asha', imageUrl: null };
const ravi: User = { id: 'user_ravi', name: 'Ravi', imageUrl: null };
const meera: User = { id: 'user_meera', name: 'Meera', imageUrl: null };
const [goa, solo] = [crypto.randomUUID(), crypto.randomUUID()];
const [ashaId, raviId, meeraId, soloId] = Array.from({ length: 4 }, () => crypto.randomUUID()) as [
  string,
  string,
  string,
  string,
];
const db = await openLocalDb();
after(() => db.$client.close());

const op = (input: OpInput) => ({ ...input, id: crypto.randomUUID(), at: new Date().toISOString() });
const send = async (user: User, ...inputs: OpInput[]) => {
  const { results } = await sync(db, user, { ops: inputs.map(op), known: {} });
  return results.map(({ error }) => error);
};
const read = async (user: User) => (await sync(db, user, { ops: [], known: {} })).changed;
const dinner = (groupId: string, payer: string, people: string[]): OpInput => ({
  type: 'expense.save',
  groupId,
  expenseId: crypto.randomUUID(),
  baseRev: 0,
  kind: 'expense',
  description: 'Dinner',
  amount: 900,
  category: 'eating-out',
  date: '2026-12-28',
  note: '',
  method: 'equal',
  repeat: null,
  items: null,
  spent: null,
  payers: [{ memberId: payer, value: 900 }],
  entries: people.map((memberId) => ({ memberId, value: 1 })),
});
const remove = (user: User) => deleteAccount(db, user, { userId: user.id });
let code: string;

/** Asha made both groups. Ravi, then Meera, joined one of them. Nobody else has joined the other. */
beforeEach(async () => {
  await db.execute(sql`truncate users, groups, members, expenses, expense_shares, applied_ops cascade`);
  await db
    .insert(users)
    .values([asha, ravi, meera].map((user) => ({ ...user, email: `${user.id}@example.com` })));
  await db.insert(sessions).values({ id: 's', token: 't', userId: asha.id, expiresAt: new Date() });
  await send(
    asha,
    { type: 'group.create', groupId: goa, name: 'Goa', icon: '🏖️', currency: 'INR', memberId: ashaId },
    { type: 'member.add', groupId: goa, memberId: raviId, name: 'Ravi', userId: null },
    { type: 'member.add', groupId: goa, memberId: meeraId, name: 'Meera', userId: null },
    { type: 'member.setUpi', groupId: goa, memberId: ashaId, upi: 'asha@bank' },
    dinner(goa, ashaId, [ashaId, raviId, meeraId]),
    { type: 'group.create', groupId: solo, name: 'Home', icon: '🏠', currency: 'INR', memberId: soloId },
    dinner(solo, soloId, [soloId]),
  );
  code = (await read(asha)).find(({ id }) => id === goa)?.inviteCode ?? '';
  await acceptInvite(db, ravi, code, raviId);
  await acceptInvite(db, meera, code, meeraId);
});

test('the others keep the name, the expenses and the balances, and the group passes on', async () => {
  const [before] = await read(ravi);
  await remove(asha);
  const [group] = await read(ravi);
  assert.ok(before && group && group.version > before.version);
  assert.deepEqual([...netBalances(group)], [...netBalances(before)]);
  const left = group.members.find(({ id }) => id === ashaId);
  assert.deepEqual([left?.name, left?.userId, left?.upi, left?.removed], ['Asha', null, null, false]);
  assert.equal(group.ownerId, ravi.id, 'to whoever has been in it longest');
  assert.deepEqual(await send(ravi, { type: 'group.delete', groupId: goa }), [null]);
});

test('nothing else of theirs is left', async () => {
  await remove(asha);
  assert.deepEqual((await db.select().from(users)).map(({ id }) => id).toSorted(), [meera.id, ravi.id]);
  assert.equal((await db.select().from(sessions)).length, 0);
  assert.deepEqual(
    (await db.select().from(groups)).map(({ id }) => id),
    [goa],
    'nobody could open the other',
  );
  await remove(ravi);
  await remove(meera);
  for (const table of [groups, members, expenses, expenseShares, expenseEvents, users]) {
    assert.equal((await db.select().from(table)).length, 0);
  }
});

test('a member who isn’t the owner leaves the group with its owner', async () => {
  await remove(ravi);
  const group = (await read(asha)).find(({ id }) => id === goa);
  assert.equal(group?.ownerId, asha.id);
  assert.equal(group?.members.find(({ id }) => id === raviId)?.userId, null);
});

test('someone who left can still get the group, and a new account can take the old name', async () => {
  await send(meera, { type: 'member.remove', groupId: goa, memberId: meeraId });
  const paidBack = { ...dinner(goa, meeraId, [ashaId]), kind: 'payment', amount: 300, method: 'exact' };
  await send(meera, {
    ...paidBack,
    payers: [{ memberId: meeraId, value: 300 }],
    entries: [{ memberId: ashaId, value: 300 }],
  } as OpInput);
  assert.deepEqual(
    await send(meera, { type: 'member.remove', groupId: goa, memberId: meeraId }),
    [null],
    'she has paid, so she can leave',
  );
  await remove(ravi);
  await remove(asha);
  const [group] = await db.select().from(groups);
  assert.equal(group?.ownerId, meera.id);
  const { unclaimed } = await readInvite(db, meera, code);
  assert.deepEqual(unclaimed.map(({ name }) => name).toSorted(), ['Asha', 'Ravi']);
});

test('only for the person on the screen', async () => {
  await assert.rejects(deleteAccount(db, ravi, { userId: asha.id }), /Someone else is signed in/);
  await assert.rejects(deleteAccount(db, ravi, null), /could not be read/);
  assert.equal((await db.select().from(users)).length, 3);
});
