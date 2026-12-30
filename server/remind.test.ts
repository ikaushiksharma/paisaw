import assert from 'node:assert/strict';
import { after, beforeEach, mock, test } from 'node:test';
import { sql } from 'drizzle-orm';
import { generateVAPIDKeys, WebPushError } from 'web-push';
import { openLocalDb } from '../db/local.ts';
import { users } from '../db/schema.ts';
import type { OpInput } from '../lib/ops.ts';
import type { User } from '../lib/types.ts';
import { acceptInvite } from './invites.ts';
import { saveSubscription } from './push.ts';
import { remind } from './remind.ts';
import { sync } from './sync.ts';

const keys = generateVAPIDKeys();
process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = keys.publicKey;
process.env.VAPID_PRIVATE_KEY = keys.privateKey;

const asha: User = { id: 'user_asha', name: 'Asha', imageUrl: null };
const ravi: User = { id: 'user_ravi', name: 'Ravi', imageUrl: null };
const stranger: User = { id: 'user_stranger', name: 'Stranger', imageUrl: null };
const groupId = crypto.randomUUID();
const [ashaId, raviId, meeraId] = [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()];
const db = await openLocalDb();
after(() => db.$client.close());

const op = (input: OpInput) => ({ ...input, id: crypto.randomUUID(), at: new Date().toISOString() });
const device = { endpoint: 'https://fcm.googleapis.com/fcm/send/phone', keys: { p256dh: 'k', auth: 'a' } };
const accepted = () => mock.fn(async (..._sent: unknown[]) => ({ statusCode: 201, body: '', headers: {} }));

/** Asha paid ₹900 for the three of them, so Ravi and Meera each owe her ₹300. Meera hasn't joined. */
beforeEach(async () => {
  await db.execute(sql`truncate users, groups, members, expenses, expense_shares, applied_ops cascade`);
  await db
    .insert(users)
    .values([asha, ravi, stranger].map((user) => ({ ...user, email: `${user.id}@example.com` })));
  const { changed } = await sync(db, asha, {
    ops: [
      op({ type: 'group.create', groupId, name: 'Goa', icon: '🏖️', currency: 'INR', memberId: ashaId }),
      op({ type: 'member.add', groupId, memberId: raviId, name: 'Ravi', userId: null }),
      op({ type: 'member.add', groupId, memberId: meeraId, name: 'Meera', userId: null }),
      op({
        type: 'expense.save',
        groupId,
        expenseId: crypto.randomUUID(),
        baseRev: 0,
        kind: 'expense',
        description: 'Dinner',
        amount: 90_000,
        category: 'eating-out',
        date: '2026-12-28',
        note: '',
        method: 'equal',
        repeat: null,
        items: null,
        spent: null,
        payers: [{ memberId: ashaId, value: 90_000 }],
        entries: [ashaId, raviId, meeraId].map((memberId) => ({ memberId, value: 1 })),
      }),
    ],
    known: {},
  });
  await acceptInvite(db, ravi, changed[0]?.inviteCode ?? '', raviId);
});

const to = (user: User, memberId: string) => ({ userId: user.id, groupId, memberId });

test('someone who owes you is notified, once a day', async () => {
  await saveSubscription(db, ravi.id, device);
  const send = accepted();
  assert.deepEqual(await remind(db, asha, to(asha, raviId), send), { sent: true });
  const message = JSON.parse(String(send.mock.calls[0]?.arguments[1]));
  assert.equal(message.body, 'A reminder from Asha: you owe ₹300');
  assert.equal(message.url, `/app?g=${groupId}&sheet=settle.${raviId}.${ashaId}`);

  await assert.rejects(remind(db, asha, to(asha, raviId), send), /already reminded Ravi/);
  await db.execute(sql`update reminders set sent_at = now() - interval '25 hours'`);
  assert.deepEqual(await remind(db, asha, to(asha, raviId), send), { sent: true });
  assert.equal(send.mock.callCount(), 2);
});

test('two taps at once send one', async () => {
  await saveSubscription(db, ravi.id, device);
  const send = accepted();
  const both = await Promise.allSettled([1, 2].map(() => remind(db, asha, to(asha, raviId), send)));
  assert.deepEqual(both.map(({ status }) => status).toSorted(), ['fulfilled', 'rejected']);
  assert.equal(send.mock.callCount(), 1);
});

test('one that reaches no device doesn’t use up the day', async () => {
  const send = accepted();
  assert.deepEqual(await remind(db, asha, to(asha, raviId), send), { sent: false }, 'turned off');
  assert.deepEqual(await remind(db, asha, to(asha, meeraId), send), { sent: false }, 'not joined');
  await saveSubscription(db, ravi.id, device);
  const gone = mock.fn(async () => {
    throw new WebPushError('gone', 410, {}, '', device.endpoint);
  });
  assert.deepEqual(await remind(db, asha, to(asha, raviId), gone), { sent: false }, 'app removed');
  await saveSubscription(db, ravi.id, device);
  assert.deepEqual(await remind(db, asha, to(asha, raviId), send), { sent: true });
});

test('only for people who owe you, in a group you are in', async () => {
  await saveSubscription(db, asha.id, device);
  const send = accepted();
  await assert.rejects(remind(db, ravi, to(ravi, ashaId), send), /doesn’t owe you/);
  await assert.rejects(remind(db, ravi, to(ravi, meeraId), send), /doesn’t owe you/);
  await assert.rejects(remind(db, stranger, to(stranger, raviId), send), /no longer in this group/);
  await assert.rejects(remind(db, asha, to(ravi, raviId), send), /Someone else is signed in/);
  await sync(db, asha, { ops: [op({ type: 'group.delete', groupId })], known: {} });
  await assert.rejects(remind(db, asha, to(asha, raviId), send), /no longer in this group/);
  assert.equal(send.mock.callCount(), 0);
});
