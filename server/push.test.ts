import assert from 'node:assert/strict';
import { after, beforeEach, mock, test } from 'node:test';
import { sql } from 'drizzle-orm';
import { generateVAPIDKeys, WebPushError } from 'web-push';
import { openLocalDb } from '../db/local.ts';
import { pushSubscriptions, users } from '../db/schema.ts';
import type { Notice } from '../lib/notices.ts';
import type { OpInput, OpOf } from '../lib/ops.ts';
import { confirmationOf } from '../lib/payments.ts';
import type { User } from '../lib/types.ts';
import { acceptInvite } from './invites.ts';
import { removeSubscription, saveSubscription, sendNotices, subscriptionSchema } from './push.ts';
import { addDueExpenses } from './repeat.ts';
import { sync } from './sync.ts';

const keys = generateVAPIDKeys();
process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = keys.publicKey;
process.env.VAPID_PRIVATE_KEY = keys.privateKey;

const asha: User = { id: 'user_asha', name: 'Asha', imageUrl: null };
const ravi: User = { id: 'user_ravi', name: 'Ravi', imageUrl: null };
const meera: User = { id: 'user_meera', name: 'Meera', imageUrl: null };
const groupId = crypto.randomUUID();
const [ashaId, raviId, meeraId] = [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()];
const db = await openLocalDb();
after(() => db.$client.close());

const op = (input: OpInput) => ({ ...input, id: crypto.randomUUID(), at: new Date().toISOString() });

/** What the others hear after someone's changes, as "person: text". */
async function heard(user: User, ...ops: unknown[]): Promise<string[]> {
  const notices: Notice[] = [];
  await sync(db, user, { ops, known: {} }, notices);
  return notices.map(({ userId, body }) => `${userId.replace('user_', '')}: ${body}`);
}

/** Paid by Asha and shared with Ravi. Meera is in the group but not on it. */
const dinner = (expenseId: string, change: Partial<OpOf<'expense.save'>> = {}) =>
  op({
    type: 'expense.save',
    groupId,
    expenseId,
    baseRev: 0,
    kind: 'expense',
    description: 'Dinner',
    amount: 100_000,
    category: 'eating-out',
    date: '2026-12-28',
    note: '',
    method: 'equal',
    repeat: null,
    items: null,
    spent: null,
    payers: [{ memberId: ashaId, value: change.amount ?? 100_000 }],
    entries: [
      { memberId: ashaId, value: 1 },
      { memberId: raviId, value: 1 },
    ],
    ...change,
  });

/** Ravi pays Asha. */
const payment = (expenseId = crypto.randomUUID()) =>
  dinner(expenseId, {
    kind: 'payment',
    description: 'Payment',
    amount: 50_000,
    method: 'exact',
    payers: [{ memberId: raviId, value: 50_000 }],
    entries: [{ memberId: ashaId, value: 50_000 }],
  });

const device = (name: string) => ({
  endpoint: `https://fcm.googleapis.com/fcm/send/${name}`,
  keys: { p256dh: 'key', auth: 'auth' },
});

const accepts = (endpoint: string) =>
  subscriptionSchema.safeParse({ endpoint, keys: { p256dh: 'key', auth: 'auth' } }).success;

beforeEach(async () => {
  await db.execute(sql`truncate users, groups, members, expenses, expense_shares, applied_ops cascade`);
  await db
    .insert(users)
    .values([asha, ravi, meera].map((user) => ({ ...user, email: `${user.id}@example.com` })));
  const { changed } = await sync(db, asha, {
    ops: [
      op({ type: 'group.create', groupId, name: 'Goa', icon: '🏖️', currency: 'INR', memberId: ashaId }),
      op({ type: 'member.add', groupId, memberId: raviId, name: 'Ravi', userId: null }),
      op({ type: 'member.add', groupId, memberId: meeraId, name: 'Meera', userId: null }),
    ],
    known: {},
  });
  const code = changed[0]?.inviteCode ?? '';
  await acceptInvite(db, ravi, code, raviId);
  await acceptInvite(db, meera, code, meeraId);
});

test('everyone but the person who did it hears about an expense, once, with their own share', async () => {
  const change = dinner(crypto.randomUUID());
  assert.deepEqual(await heard(asha, change), [
    'ravi: Asha added Dinner: ₹1,000\nYou owe ₹500',
    'meera: Asha added Dinner: ₹1,000\nYou’re not part of this one.',
  ]);
  assert.deepEqual(await heard(asha, change), [], 'sent again because the reply got lost');
});

test('edits, comments, deleting and restoring are heard too', async () => {
  const expenseId = crypto.randomUUID();
  await heard(asha, dinner(expenseId));
  const target = { groupId, expenseId };
  const more = { amount: 200_000, date: '2026-12-27' };
  assert.deepEqual(await heard(ravi, dinner(expenseId, { baseRev: 1, ...more })), [
    'asha: Ravi changed Dinner: the amount from ₹1,000 to ₹2,000 and the date\nYou get back ₹1,000',
    'meera: Ravi changed Dinner: the amount from ₹1,000 to ₹2,000 and the date',
  ]);
  assert.deepEqual(await heard(ravi, dinner(expenseId, { baseRev: 2, ...more })), [], 'nothing changed');
  const first = async (user: User, input: OpInput) => (await heard(user, op(input)))[0];
  assert.equal(
    await first(ravi, { type: 'comment.add', ...target, text: 'With dessert?' }),
    'asha: Ravi on Dinner: With dessert?',
  );
  assert.equal(
    await first(asha, { type: 'expense.delete', ...target, baseRev: 3 }),
    'ravi: Asha deleted Dinner (₹2,000)',
  );
  assert.equal(
    await first(asha, { type: 'expense.restore', ...target, baseRev: 4 }),
    'ravi: Asha brought back Dinner (₹2,000)',
  );
});

test('a payment says who paid whom', async () => {
  assert.deepEqual(await heard(ravi, payment()), ['asha: Ravi paid you ₹500', 'meera: Ravi paid Asha ₹500']);
  assert.deepEqual(await heard(asha, payment()), [
    'ravi: Asha recorded that you paid Asha ₹500',
    'meera: Asha recorded that Ravi paid Asha ₹500',
  ]);
});

test('only the person who paid hears that it arrived, and only the one who was paid can say so', async () => {
  const expenseId = crypto.randomUUID();
  const sent = payment(expenseId);
  await heard(ravi, sent);
  const confirm = (baseRev: number) => op({ type: 'payment.confirm', groupId, expenseId, baseRev });
  const load = async () => {
    const { changed } = await sync(db, asha, { ops: [], known: {} });
    const found = changed[0]?.expenses.find(({ id }) => id === expenseId);
    assert.ok(found);
    return found;
  };
  for (const user of [ravi, meera]) {
    const { results } = await sync(db, user, { ops: [confirm(1)], known: {} });
    assert.equal(results[0]?.error, 'Only the person who was paid can confirm this.');
  }
  assert.equal(confirmationOf(await load()), null);
  assert.deepEqual(await heard(asha, confirm(1)), ['ravi: Asha got your ₹500']);
  assert.deepEqual(await heard(asha, confirm(1)), [], 'a second time says nothing new');
  assert.equal(confirmationOf(await load())?.memberId, ashaId);
  assert.equal((await load()).rev, 1, 'it doesn’t get in the way of an edit');

  const edit = (baseRev: number, change: Partial<OpOf<'expense.save'>>) => ({
    ...sent,
    id: crypto.randomUUID(),
    baseRev,
    ...change,
  });
  await heard(ravi, edit(1, { note: 'By UPI' }));
  assert.ok(confirmationOf(await load()), 'a note changes nothing about what arrived');
  const less = [{ memberId: raviId, value: 40_000 }];
  const got = [{ memberId: ashaId, value: 40_000 }];
  await heard(ravi, edit(2, { amount: 40_000, payers: less, entries: got }));
  assert.equal(confirmationOf(await load()), null, 'another amount has to be confirmed again');
  const { results } = await sync(db, asha, { ops: [confirm(2)], known: {} });
  assert.match(results[0]?.error ?? '', /Ravi changed this expense first/, 'she saw the old amount');
});

test('refused changes, settings and people who left are quiet, and an import is one notification', async () => {
  const wrong = { payers: [{ memberId: ashaId, value: 5 }] };
  assert.deepEqual(await heard(asha, dinner(crypto.randomUUID(), wrong)), []);
  assert.deepEqual(
    await heard(asha, op({ type: 'member.rename', groupId, memberId: raviId, name: 'R' })),
    [],
  );
  assert.deepEqual(await heard(asha, op({ type: 'member.remove', groupId, memberId: meeraId })), []);
  const many = Array.from({ length: 6 }, () => dinner(crypto.randomUUID()));
  assert.deepEqual(await heard(asha, ...many), ['ravi: Asha added several expenses.']);
});

test('a repeating expense that adds itself is heard by those who don’t have the app open', async () => {
  await heard(
    asha,
    dinner(crypto.randomUUID(), { description: 'Rent', date: '2099-01-01', repeat: 'month' }),
  );
  const notices: Notice[] = [];
  await addDueExpenses(db, ravi, notices, '2099-02-01');
  assert.deepEqual(
    notices.map(({ userId, body }) => [userId, body]),
    [
      [asha.id, 'Rent repeated: ₹1,000\nYou get back ₹500'],
      [meera.id, 'Rent repeated: ₹1,000\nYou’re not part of this one.'],
    ],
  );
});

test('a notice goes to that person’s devices only, and an address that is gone is forgotten', async () => {
  for (const name of ['phone', 'old-phone', 'laptop']) await saveSubscription(db, ravi.id, device(name));
  await saveSubscription(db, meera.id, device('tablet'));
  // Someone else turned them on in the same browser.
  await saveSubscription(db, meera.id, device('laptop'));

  // Only your own can be removed.
  await removeSubscription(db, ravi.id, device('tablet').endpoint);
  await saveSubscription(db, ravi.id, device('sold'));
  await removeSubscription(db, ravi.id, device('sold').endpoint);

  const send = mock.fn(async ({ endpoint }: { endpoint: string }) => {
    if (endpoint.endsWith('old-phone')) throw new WebPushError('gone', 410, {}, '', endpoint);
    return { statusCode: 201, body: '', headers: {} };
  });
  await sendNotices(db, [{ userId: ravi.id, title: 'Goa', body: 'Hi', url: '/app' }], send);
  const reached = send.mock.calls.map((call) => call.arguments[0].endpoint.split('/').at(-1));
  assert.deepEqual(reached.toSorted(), ['old-phone', 'phone']);
  const left = await db.select().from(pushSubscriptions);
  assert.deepEqual(left.map(({ endpoint }) => endpoint.split('/').at(-1)).toSorted(), [
    'laptop',
    'phone',
    'tablet',
  ]);
});

test('only the browsers’ own push services are accepted', () => {
  assert.ok(accepts('https://fcm.googleapis.com/fcm/send/abc'));
  assert.ok(accepts('https://web.push.apple.com/abc'));
  assert.ok(accepts('https://push.helium.computer/wpush/v2/abc'));
  for (const bad of [
    'http://fcm.googleapis.com/x',
    'https://169.254.169.254/latest',
    'https://evilgoogleapis.com/x',
    'https://fcm.googleapis.com.evil.example/x',
  ]) {
    assert.ok(!accepts(bad), bad);
  }
});
