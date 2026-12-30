import { and, asc, eq, inArray, isNotNull } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { billPhotos, expenseEvents, expenses, expenseShares, groups, members, users } from '../db/schema.ts';
import type { ExpenseEvent, Group, Share } from '../lib/types.ts';

function groupBy<Item>(items: Item[], key: (item: Item) => string): Map<string, Item[]> {
  const result = new Map<string, Item[]>();
  for (const item of items) {
    const list = result.get(key(item));
    if (list) list.push(item);
    else result.set(key(item), [item]);
  }
  return result;
}

/** The UPI ID someone already uses in another group, for when they are added to a new one. */
export async function knownUpi(db: Db, userId: string): Promise<string | null> {
  const [row] = await db
    .select({ upi: members.upi })
    .from(members)
    .where(and(eq(members.userId, userId), isNotNull(members.upi)))
    .limit(1);
  return row?.upi ?? null;
}

const toIso = (time: string) => new Date(time).toISOString();

function toEvent(row: typeof expenseEvents.$inferSelect): ExpenseEvent {
  const { id, memberId, kind } = row;
  const event = { id, memberId, at: toIso(row.at) };
  if (kind === 'comment') return { ...event, kind, text: row.text ?? '' };
  if (kind === 'edit') return { ...event, kind, changes: row.changes ?? [] };
  return { ...event, kind };
}

/** Reads whole groups, or only some of their expenses. An empty list leaves expenses out. */
export async function loadGroups(db: Db, ids: string[], expenseIds?: string[]): Promise<Group[]> {
  if (ids.length === 0) return [];
  const wanted = and(inArray(expenses.groupId, ids), expenseIds && inArray(expenses.id, expenseIds));
  // One after another, because a transaction has a single connection.
  const groupRows = await db.select().from(groups).where(inArray(groups.id, ids));
  const memberRows = await db
    .select({ member: members, imageUrl: users.imageUrl })
    .from(members)
    .leftJoin(users, eq(users.id, members.userId))
    .where(inArray(members.groupId, ids))
    .orderBy(asc(members.position));
  const expenseRows =
    expenseIds?.length === 0
      ? []
      : await db
          .select({ expense: expenses, photoId: billPhotos.id })
          .from(expenses)
          .leftJoin(billPhotos, eq(billPhotos.expenseId, expenses.id))
          .where(wanted);
  const shareRows =
    expenseRows.length === 0
      ? []
      : await db
          .select({ share: expenseShares })
          .from(expenseShares)
          .innerJoin(expenses, eq(expenses.id, expenseShares.expenseId))
          .where(wanted)
          .orderBy(asc(expenseShares.position));

  const eventRows =
    expenseRows.length === 0
      ? []
      : await db
          .select({ event: expenseEvents })
          .from(expenseEvents)
          .innerJoin(expenses, eq(expenses.id, expenseEvents.expenseId))
          .where(wanted)
          .orderBy(asc(expenseEvents.at));

  const membersOf = groupBy(memberRows, (row) => row.member.groupId);
  const expensesOf = groupBy(expenseRows, (row) => row.expense.groupId);
  const sharesOf = groupBy(
    shareRows.map((row) => row.share),
    (share) => share.expenseId,
  );

  const eventsOf = groupBy(
    eventRows.map((row) => row.event),
    (event) => event.expenseId,
  );

  return groupRows.map(({ deletedAt: _deletedAt, ...group }) => ({
    ...group,
    members: (membersOf.get(group.id) ?? []).map(({ member, imageUrl }) => ({
      id: member.id,
      name: member.name,
      userId: member.userId,
      imageUrl,
      upi: member.upi,
      removed: member.removed,
      archived: member.archived,
    })),
    expenses: (expensesOf.get(group.id) ?? []).map(
      ({ expense: { groupId: _groupId, ...expense }, photoId }) => ({
        ...expense,
        photoId,
        createdAt: toIso(expense.createdAt),
        updatedAt: toIso(expense.updatedAt),
        shares: (sharesOf.get(expense.id) ?? []).map(({ memberId, paid, owed, input }): Share => ({
          memberId,
          paid,
          owed,
          input,
        })),
        events: (eventsOf.get(expense.id) ?? []).map(toEvent),
      }),
    ),
  }));
}
