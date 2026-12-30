import { asc, eq, inArray, isNotNull, and, ne, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '../db/client.ts';
import { expenses, groups, members, users } from '../db/schema.ts';
import { RuleError } from '../lib/split.ts';
import type { User } from '../lib/types.ts';
import { checkSameUser } from './same-user.ts';

const requestSchema = z.object({ userId: z.string() });

/**
 * Deletes someone's account for good. Old expenses still have to add up for the others, so in their groups
 * the person stays as a name without an account, with the balance they had. A group they made passes to
 * whoever has been in it longest. Groups where no one else has an account are deleted with everything in
 * them, because nobody could open them again.
 */
export async function deleteAccount(db: Db, user: User, body: unknown): Promise<void> {
  const { data } = requestSchema.safeParse(body);
  if (!data) throw new RuleError('This request could not be read.');
  checkSameUser(user, data.userId);

  await db.transaction(async (tx) => {
    const joined = tx.select({ id: members.groupId }).from(members).where(eq(members.userId, user.id));
    // Locked in the same order as everywhere else, so that two people doing this at once don't block each
    // other. The groups come before the person, as in a sync.
    const theirs = await tx
      .select({ id: groups.id, ownerId: groups.ownerId })
      .from(groups)
      .where(or(inArray(groups.id, joined), eq(groups.ownerId, user.id)))
      .orderBy(groups.id)
      .for('update');
    const ids = theirs.map(({ id }) => id);
    // Someone who left a group can come back with its link, so they count too, after those still in it.
    const others = await tx
      .select({ groupId: members.groupId, userId: members.userId })
      .from(members)
      .where(and(inArray(members.groupId, ids), isNotNull(members.userId), ne(members.userId, user.id)))
      .orderBy(asc(members.removed), asc(members.position));
    const heirs = new Map(others.toReversed().map(({ groupId, userId }) => [groupId, userId]));

    for (const { id, ownerId } of theirs) {
      const heir = heirs.get(id);
      if (!heir) continue;
      await tx
        .update(groups)
        .set({ version: sql`${groups.version} + 1`, ...(ownerId === user.id && { ownerId: heir }) })
        .where(eq(groups.id, id));
    }
    await tx
      .update(members)
      .set({ userId: null, upi: null, archived: false })
      .where(eq(members.userId, user.id));

    const abandoned = ids.filter((id) => !heirs.has(id));
    // Shares, comments and photos go with their expense.
    await tx.delete(expenses).where(inArray(expenses.groupId, abandoned));
    await tx.delete(members).where(inArray(members.groupId, abandoned));
    await tx.delete(groups).where(inArray(groups.id, abandoned));
    // Logins, notifications, reminders and their picture go with the person.
    await tx.delete(users).where(eq(users.id, user.id));
  });
}
