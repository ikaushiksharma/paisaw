import { and, count, eq, gte, isNull, sql } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { expenses, groups, users } from '../db/schema.ts';

/** One line on the admin dashboard. `added` is how many of them are new, where the database knows. */
type Stat = { label: string; total: number; added?: number };

/** How much the app is used: only counts, never what anyone wrote or spent. */
export async function readStats(db: Db, days: number): Promise<Stat[]> {
  const since = new Date(Date.now() - days * 86_400_000);
  const ofKind = (kind: 'expense' | 'payment') =>
    db
      .select({
        total: count(),
        added: sql<number>`count(*) filter (where ${gte(expenses.createdAt, since.toISOString())})`.mapWith(
          Number,
        ),
      })
      .from(expenses)
      .where(and(eq(expenses.kind, kind), eq(expenses.deleted, false)));

  const [[people], [open], [spent], [paid]] = await Promise.all([
    db
      .select({
        total: count(),
        added: sql<number>`count(*) filter (where ${gte(users.createdAt, since)})`.mapWith(Number),
      })
      .from(users),
    db.select({ total: count() }).from(groups).where(isNull(groups.deletedAt)),
    ofKind('expense'),
    ofKind('payment'),
  ]);
  return [
    { label: 'People', total: 0, ...people },
    { label: 'Groups', total: 0, ...open },
    { label: 'Expenses', total: 0, ...spent },
    { label: 'Payments', total: 0, ...paid },
  ];
}
