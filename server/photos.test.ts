import assert from 'node:assert/strict';
import { after, beforeEach, test } from 'node:test';
import { sql } from 'drizzle-orm';
import sharp from 'sharp';
import { openLocalDb } from '../db/local.ts';
import { billPhotos, users } from '../db/schema.ts';
import type { OpInput } from '../lib/ops.ts';
import type { User } from '../lib/types.ts';
import { acceptInvite } from './invites.ts';
import { readPhoto, removePhoto, savePhoto } from './photos.ts';
import { sync } from './sync.ts';

const asha: User = { id: 'user_asha', name: 'Asha', imageUrl: null };
const ravi: User = { id: 'user_ravi', name: 'Ravi', imageUrl: null };
const stranger: User = { id: 'user_stranger', name: 'Stranger', imageUrl: null };
const groupId = crypto.randomUUID();
const expenseId = crypto.randomUUID();
const [ashaId, raviId] = [crypto.randomUUID(), crypto.randomUUID()];
const db = await openLocalDb();
after(() => db.$client.close());

const op = (input: OpInput) => ({ ...input, id: crypto.randomUUID(), at: new Date().toISOString() });
const send = async (user: User, input: OpInput) => {
  const { results } = await sync(db, user, { ops: [op(input)], known: {} });
  return results[0]?.error;
};
const read = async (user: User) => {
  const { changed } = await sync(db, user, { ops: [], known: {} });
  return { version: changed[0]?.version ?? 0, expense: changed[0]?.expenses[0] };
};
const dinner = (baseRev = 0, description = 'Dinner'): OpInput => ({
  type: 'expense.save',
  groupId,
  expenseId,
  baseRev,
  kind: 'expense',
  description,
  amount: 1000,
  category: 'eating-out',
  date: '2026-12-28',
  note: '',
  method: 'equal',
  repeat: null,
  items: null,
  spent: null,
  payers: [{ memberId: ashaId, value: 1000 }],
  entries: [ashaId, raviId].map((memberId) => ({ memberId, value: 1 })),
});

const jpeg = async (width: number, height: number) => {
  const image = sharp({ create: { width, height, channels: 3, background: 'white' } });
  return (await image.jpeg().toBuffer()).toString('base64');
};
const bill = await jpeg(900, 1600);
const body = (user: User, photo = bill) => ({ userId: user.id, expenseId, jpeg: photo });

beforeEach(async () => {
  await db.execute(sql`truncate users, groups, members, expenses, expense_shares, applied_ops cascade`);
  await db
    .insert(users)
    .values([asha, ravi, stranger].map((user) => ({ ...user, email: `${user.id}@example.com` })));
  const { changed } = await sync(db, asha, {
    ops: [
      op({ type: 'group.create', groupId, name: 'Goa', icon: '🏖️', currency: 'INR', memberId: ashaId }),
      op({ type: 'member.add', groupId, memberId: raviId, name: 'Ravi', userId: null }),
      op(dinner()),
    ],
    known: {},
  });
  await acceptInvite(db, ravi, changed[0]?.inviteCode ?? '', raviId);
});

test('a photo reaches the others, and stays through an edit but not on to a new expense', async () => {
  const before = await read(ravi);
  assert.equal(before.expense?.photoId, null);
  await savePhoto(db, asha, body(asha));
  const { version, expense } = await read(ravi);
  assert.ok(expense?.photoId && version > before.version);
  assert.deepEqual(
    Buffer.from((await readPhoto(db, ravi.id, expense.photoId)) ?? []).toString('base64'),
    bill,
  );

  assert.equal(await send(ravi, dinner(1, 'Late dinner')), null);
  assert.equal((await read(asha)).expense?.photoId, expense.photoId);

  await savePhoto(db, ravi, body(ravi));
  const next = (await read(asha)).expense?.photoId ?? '';
  assert.notEqual(next, expense.photoId, 'a new address, as browsers keep the old one');
  assert.equal(await readPhoto(db, asha.id, expense.photoId), null);
  await removePhoto(db, asha, { userId: asha.id, expenseId });
  assert.equal((await read(asha)).expense?.photoId, null);
  assert.equal(await readPhoto(db, asha.id, next), null);
});

test('only people in the group can see, add or remove one', async () => {
  await savePhoto(db, asha, body(asha));
  const id = (await read(asha)).expense?.photoId ?? '';
  assert.equal(await readPhoto(db, stranger.id, id), null);
  await assert.rejects(savePhoto(db, stranger, body(stranger)), /no longer exists/);
  await assert.rejects(removePhoto(db, stranger, { userId: stranger.id, expenseId }), /no longer exists/);
  await assert.rejects(savePhoto(db, ravi, body(asha)), /Someone else is signed in/);
  assert.equal((await read(asha)).expense?.photoId, id);

  await send(asha, { type: 'expense.delete', groupId, expenseId, baseRev: 1 });
  assert.equal(await readPhoto(db, asha.id, id), null, 'not while the expense is deleted');
  await send(asha, { type: 'expense.restore', groupId, expenseId, baseRev: 2 });
  assert.ok(await readPhoto(db, ravi.id, id), 'and back with it');
  await send(asha, { type: 'expense.delete', groupId, expenseId, baseRev: 3 });
  await send(ravi, { type: 'member.remove', groupId, memberId: raviId });
  await send(asha, { type: 'expense.restore', groupId, expenseId, baseRev: 4 });
  assert.equal(await readPhoto(db, ravi.id, id), null, 'not after leaving');
});

test('anything but a JPEG of a sensible size is refused', async () => {
  const png = await sharp({ create: { width: 9, height: 9, channels: 3, background: 'red' } })
    .png()
    .toBuffer();
  const cut = Buffer.from(bill, 'base64').subarray(0, 900).toString('base64');
  const huge = Buffer.concat([Buffer.from(bill, 'base64'), Buffer.alloc(400_000)]).toString('base64');
  for (const photo of [png.toString('base64'), cut, huge, '', 'junk', await jpeg(1601, 10)]) {
    await assert.rejects(savePhoto(db, asha, body(asha, photo)), /can’t be used/);
  }
  assert.equal((await read(asha)).expense?.photoId, null);
});

test('deleting a group frees the space its photos took', async () => {
  await savePhoto(db, asha, body(asha));
  await send(asha, { type: 'group.delete', groupId });
  assert.equal((await db.select().from(billPhotos)).length, 0);
});
