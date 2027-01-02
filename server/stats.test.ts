import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { sql } from 'drizzle-orm';
import { openLocalDb } from '../db/local.ts';
import { sessions, users } from '../db/schema.ts';
import type { OpInput } from '../lib/ops.ts';
import type { User } from '../lib/types.ts';
import { readStats } from './stats.ts';
import { sync } from './sync.ts';

const asha: User = { id: 'user_asha', name: 'Asha', imageUrl: null };
const db = await openLocalDb();
after(() => db.$client.close());

const op = (input: OpInput) => ({ ...input, id: crypto.randomUUID(), at: new Date().toISOString() });

const login = (id: string, userId: string, updatedAt: Date) => ({
  id,
  token: id,
  userId,
  expiresAt: new Date('2099-01-01'),
  updatedAt,
});

test('counts what is there, and what is new', async () => {
  await db.insert(users).values([
    { ...asha, email: 'asha@example.com' },
    { id: 'user_old', name: 'Old', email: 'old@example.com', createdAt: new Date('2026-01-01') },
  ]);
  await db
    .insert(sessions)
    .values([
      login('phone', asha.id, new Date()),
      login('laptop', asha.id, new Date()),
      login('old', 'user_old', new Date('2026-01-01')),
    ]);
  const [groupId, goneId] = [crypto.randomUUID(), crypto.randomUUID()];
  const [memberId, oldId, deletedId] = [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()];
  const group = { type: 'group.create', name: 'Goa', icon: '🏖️', currency: 'INR' } as const;
  const save = (expenseId: string, kind: 'expense' | 'payment') =>
    op({
      type: 'expense.save',
      groupId,
      expenseId,
      baseRev: 0,
      kind,
      description: 'Dinner',
      amount: 900,
      category: 'eating-out',
      date: '2026-12-28',
      note: '',
      method: 'equal',
      repeat: null,
      items: null,
      spent: null,
      payers: [{ memberId, value: 900 }],
      entries: [{ memberId, value: 1 }],
    });
  const { results } = await sync(db, asha, {
    ops: [
      op({ ...group, groupId, memberId }),
      op({ ...group, groupId: goneId, memberId: crypto.randomUUID() }),
      op({ type: 'group.delete', groupId: goneId }),
      save(crypto.randomUUID(), 'expense'),
      save(oldId, 'expense'),
      save(deletedId, 'expense'),
      op({ type: 'expense.delete', groupId, expenseId: deletedId, baseRev: 1 }),
    ],
    known: {},
  });
  assert.deepEqual(
    results.map((result) => result.error),
    results.map(() => null),
  );
  await db.execute(sql`update expenses set created_at = now() - interval '40 days' where id = ${oldId}`);

  assert.deepEqual(await readStats(db, 28), [
    { label: 'People', total: 2, added: 1 },
    { label: 'Active people', total: 1 },
    { label: 'Groups', total: 1 },
    { label: 'Expenses', total: 2, added: 1 },
    { label: 'Payments', total: 0, added: 0 },
  ]);
});
