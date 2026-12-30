import { randomBytes } from 'node:crypto';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { Db } from '../db/client.ts';
import { appliedOps, billPhotos, expenses, groups, members } from '../db/schema.ts';
import { applyOp } from '../lib/apply.ts';
import { type Notice, noticesFor } from '../lib/notices.ts';
import { type Op, type OpResult, opSchema, type SyncResponse } from '../lib/ops.ts';
import { RuleError } from '../lib/split.ts';
import type { Group, User } from '../lib/types.ts';
import { persistExpenses } from './expenses.ts';
import { knownUpi, loadGroups } from './groups.ts';
import { errorCode, retryIfDropped } from './dropped.ts';
import { addDueExpenses } from './repeat.ts';

const newInviteCode = () => randomBytes(12).toString('base64url');

type Request = { ops: unknown[]; known: Record<string, number> };

/**
 * Applies the browser's waiting changes, then returns the groups that differ from its copy. Changes that
 * were already saved are skipped, so it is safe to run again. What the others in a group should hear about is
 * added to `notices` as soon as it is saved, so it isn't lost if something after it fails.
 */
export const sync = (db: Db, user: User, request: Request, notices: Notice[] = []): Promise<SyncResponse> =>
  retryIfDropped(() => syncOnce(db, user, request, notices));

async function syncOnce(db: Db, user: User, request: Request, notices: Notice[]): Promise<SyncResponse> {
  const results = await runOps(db, user, request.ops, notices);
  await addDueExpenses(db, user, notices);

  const mine = await db
    .select({ id: groups.id, version: groups.version })
    .from(members)
    .innerJoin(groups, eq(groups.id, members.groupId))
    .where(and(eq(members.userId, user.id), eq(members.removed, false), isNull(groups.deletedAt)));
  const changed = mine.filter((group) => request.known[group.id] !== group.version);

  return {
    user,
    results,
    groupIds: mine.map((group) => group.id),
    changed: await loadGroups(
      db,
      changed.map((group) => group.id),
    ),
  };
}

type Batch = { groupId: string; ops: Op[] };
type Saved = { results: OpResult[]; notices: Notice[] };

/** Changes to one group that follow each other are saved together. An import is a single batch. */
async function runOps(db: Db, user: User, raw: unknown[], notices: Notice[]): Promise<OpResult[]> {
  const results: OpResult[] = [];
  let batch: Batch | null = null;
  const finish = async () => {
    if (batch) results.push(...(await runBatch(db, user, batch, notices)));
    batch = null;
  };
  for (const item of raw) {
    const { data: op } = opSchema.safeParse(item);
    if (!op || op.groupId !== batch?.groupId) await finish();
    if (op) {
      batch ??= { groupId: op.groupId, ops: [] };
      batch.ops.push(op);
    } else {
      const id = typeof item === 'object' && item && 'id' in item ? String(item.id) : '';
      results.push({ id, error: 'This change could not be read.' });
    }
  }
  await finish();
  return results;
}

async function runBatch(db: Db, user: User, batch: Batch, notices: Notice[]): Promise<OpResult[]> {
  try {
    const saved = await db.transaction((tx) => saveBatch(tx, user, batch));
    notices.push(...saved.notices);
    return saved.results;
  } catch (error) {
    // Only when the data itself was refused is there no point in sending it again.
    if (!/^2[23]/.test(errorCode(error))) throw error;
    const { groupId, ops } = batch;
    const [only] = ops;
    if (only && ops.length === 1) return [{ id: only.id, error: 'This change could not be saved.' }];
    // One of them is to blame. The others still count.
    const results: OpResult[] = [];
    for (const op of ops) {
      results.push(...(await runBatch(db, user, { groupId, ops: [op] }, notices)));
    }
    return results;
  }
}

/**
 * Works out every change in memory and writes the outcome once. The number of trips to the database is the
 * same for one change as for a hundred, which matters when it is far away.
 */
async function saveBatch(tx: Db, user: User, { groupId, ops }: Batch): Promise<Saved> {
  const remembered = await tx
    .insert(appliedOps)
    .values(ops.map(({ id }) => ({ id })))
    .onConflictDoNothing()
    .returning({ id: appliedOps.id });
  const fresh = new Set(remembered.map(({ id }) => id));
  if (fresh.size === 0) return { results: ops.map(({ id }) => ({ id, error: null })), notices: [] };

  // Locking the group makes changes to it happen one at a time.
  const [locked] = await tx
    .select({ deletedAt: groups.deletedAt })
    .from(groups)
    .where(eq(groups.id, groupId))
    .for('update');
  let deleted = Boolean(locked?.deletedAt);
  const [before = null] = locked && !deleted ? await loadGroups(tx, [groupId], expensesNeeded(ops)) : [];

  let after = before;
  let newInvite = false;
  const start = Date.now();
  const results: OpResult[] = [];
  for (const [index, op] of ops.entries()) {
    // Saved before, or twice in this batch.
    if (!fresh.delete(op.id)) {
      results.push({ id: op.id, error: null });
      continue;
    }
    try {
      if (deleted) throw new RuleError('This group was deleted.');
      // A millisecond apart, so that things added together keep their order.
      const next = applyOp(after, op, user, new Date(start + index).toISOString());
      if (op.type === 'member.add' && op.userId) await checkKnownPerson(tx, user.id, op.userId);
      after = next;
      deleted = next === null;
      newInvite ||= op.type === 'group.resetInvite';
      results.push({ id: op.id, error: null });
    } catch (error) {
      if (!(error instanceof RuleError)) throw error;
      results.push({ id: op.id, error: error.message });
    }
  }

  const refused = results.flatMap(({ id, error }) => (error ? [id] : []));
  if (refused.length > 0) await tx.delete(appliedOps).where(inArray(appliedOps.id, refused));
  if (after !== before || newInvite) await persist(tx, groupId, before, after, newInvite);
  return { results, notices: after ? noticesFor(before, after, user.id) : [] };
}

/** The expenses the rules need to see: those being changed, or all of them for someone's balance. */
function expensesNeeded(ops: Op[]): string[] | undefined {
  if (ops.some((op) => op.type === 'member.remove')) return undefined;
  return ops.flatMap((op) => ('expenseId' in op ? [op.expenseId] : []));
}

/** You can only add someone's account to a group if you already share a group with them. */
async function checkKnownPerson(tx: Db, userId: string, otherId: string): Promise<void> {
  const other = alias(members, 'other');
  const shared = await tx
    .select({ id: members.id })
    .from(members)
    .innerJoin(other, eq(other.groupId, members.groupId))
    .where(
      and(
        eq(members.userId, userId),
        eq(members.removed, false),
        eq(other.userId, otherId),
        eq(other.removed, false),
      ),
    )
    .limit(1);
  if (shared.length === 0) throw new RuleError('Send this person the invite link instead.');
}

/** Writes the difference between a group as it was and as it should be. */
async function persist(
  tx: Db,
  groupId: string,
  before: Group | null,
  after: Group | null,
  newInvite: boolean,
): Promise<void> {
  if (!after) {
    await tx
      .update(groups)
      .set({ deletedAt: sql`now()` })
      .where(eq(groups.id, groupId));
    // Nobody can open them any more, and they are most of what a group takes up.
    const gone = tx.select({ id: expenses.id }).from(expenses).where(eq(expenses.groupId, groupId));
    await tx.delete(billPhotos).where(inArray(billPhotos.expenseId, gone));
    return;
  }
  if (before) {
    const { name, icon, simplify, defaultSplit, budget } = after;
    await tx
      .update(groups)
      .set({
        name,
        icon,
        simplify,
        defaultSplit,
        budget,
        version: sql`${groups.version} + 1`,
        ...(newInvite && { inviteCode: newInviteCode() }),
      })
      .where(eq(groups.id, groupId));
  } else {
    const { members: _members, expenses: _expenses, ...group } = after;
    await tx.insert(groups).values({ ...group, inviteCode: newInviteCode(), version: 1 });
  }
  await persistMembers(tx, before, after);
  await persistExpenses(tx, before, after);
}

async function persistMembers(tx: Db, before: Group | null, after: Group): Promise<void> {
  const old = new Map(before?.members.map((member) => [member.id, member]));
  const added: (typeof members.$inferInsert)[] = [];
  for (const member of after.members) {
    if (old.get(member.id) === member) continue;
    const { id, name, userId, upi, removed, archived } = member;
    if (old.has(id)) {
      await tx.update(members).set({ name, upi, removed, archived }).where(eq(members.id, id));
    } else {
      const known = userId && !upi ? await knownUpi(tx, userId) : upi;
      added.push({ id, groupId: after.id, name, userId, upi: known, removed, archived });
    }
  }
  if (added.length > 0) await tx.insert(members).values(added);
}
