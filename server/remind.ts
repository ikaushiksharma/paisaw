import { and, eq, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '../db/client.ts';
import { groups, members, reminders } from '../db/schema.ts';
import { transfers } from '../lib/balances.ts';
import { formatMoney } from '../lib/money.ts';
import { RuleError } from '../lib/split.ts';
import type { User } from '../lib/types.ts';
import { loadGroups } from './groups.ts';
import { sendNotices } from './push.ts';
import { checkSameUser } from './same-user.ts';

const reminderSchema = z.object({ userId: z.string(), groupId: z.uuid(), memberId: z.uuid() });

/**
 * Notifies someone who owes this person money, at most once a day. `sent` is false when they have no
 * device that can be reached, and then it doesn't count.
 */
export async function remind(
  db: Db,
  user: User,
  body: unknown,
  send?: Parameters<typeof sendNotices>[2],
): Promise<{ sent: boolean }> {
  const { data } = reminderSchema.safeParse(body);
  if (!data) throw new RuleError('This request could not be read.');
  checkSameUser(user, data.userId);

  const [mine] = await db
    .select({ id: members.id })
    .from(members)
    .innerJoin(groups, eq(groups.id, members.groupId))
    .where(
      and(
        eq(members.groupId, data.groupId),
        eq(members.userId, user.id),
        eq(members.removed, false),
        isNull(groups.deletedAt),
      ),
    );
  if (!mine) throw new RuleError('You are no longer in this group.');
  const [group] = await loadGroups(db, [data.groupId]);
  const debt = group && transfers(group).find(({ from, to }) => from === data.memberId && to === mine.id);
  if (!debt) throw new RuleError('This person doesn’t owe you anything here.');
  const people = new Map(group.members.map((member) => [member.id, member]));
  const debtor = people.get(debt.from);
  if (!debtor?.userId) return { sent: false };

  // Claimed first, so that two taps at once can't both go out.
  const pair = { fromUser: user.id, toUser: debtor.userId };
  const [claimed] = await db
    .insert(reminders)
    .values(pair)
    .onConflictDoUpdate({
      target: [reminders.fromUser, reminders.toUser],
      set: { sentAt: sql`now()` },
      setWhere: sql`${reminders.sentAt} < now() - interval '1 day'`,
    })
    .returning();
  if (!claimed) throw new RuleError(`You already reminded ${debtor.name} in the last 24 hours.`);

  const notice = {
    userId: debtor.userId,
    title: `${group.icon} ${group.name}`,
    body: `A reminder from ${people.get(mine.id)?.name}: you owe ${formatMoney(debt.amount, group.currency)}`,
    url: `/app?g=${group.id}&sheet=settle.${debt.from}.${debt.to}`,
  };
  const sent = (await sendNotices(db, [notice], send)) > 0;
  if (!sent) {
    await db
      .delete(reminders)
      .where(and(eq(reminders.fromUser, pair.fromUser), eq(reminders.toUser, pair.toUser)));
  }
  return { sent };
}
