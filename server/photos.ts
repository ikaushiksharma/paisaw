import { and, eq, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '../db/client.ts';
import { billPhotos, expenses, groups, members } from '../db/schema.ts';
import { PHOTO_BYTES, PHOTO_SIDE } from '../lib/photo.ts';
import { RuleError } from '../lib/split.ts';
import type { User } from '../lib/types.ts';
import { jpegSchema, readJpeg } from './jpeg.ts';
import { checkSameUser } from './same-user.ts';

const targetSchema = z.object({ userId: z.string(), expenseId: z.uuid() });
const photoSchema = targetSchema.extend({ jpeg: jpegSchema(PHOTO_BYTES) });

/** Runs `change` with the expense's group locked, for someone in that group, and tells browsers to fetch it. */
async function changePhoto(db: Db, user: User, expenseId: string, change: (tx: Db) => Promise<unknown>) {
  await db.transaction(async (tx) => {
    const [found] = await tx
      .select({ groupId: groups.id })
      .from(expenses)
      .innerJoin(groups, and(eq(groups.id, expenses.groupId), isNull(groups.deletedAt)))
      .innerJoin(members, and(eq(members.groupId, groups.id), eq(members.removed, false)))
      .where(and(eq(expenses.id, expenseId), eq(expenses.deleted, false), eq(members.userId, user.id)))
      .for('update', { of: groups });
    if (!found) throw new RuleError('This expense no longer exists.');
    await change(tx);
    await tx
      .update(groups)
      .set({ version: sql`${groups.version} + 1` })
      .where(eq(groups.id, found.groupId));
  });
}

/** Attaches a photo to an expense, in place of the one it had. */
export async function savePhoto(db: Db, user: User, body: unknown): Promise<void> {
  const { data } = photoSchema.safeParse(body);
  if (data) checkSameUser(user, data.userId);
  const jpeg = await readJpeg(data?.jpeg, {
    bytes: PHOTO_BYTES,
    pixels: PHOTO_SIDE ** 2,
    fits: (width, height) => Math.max(width, height) <= PHOTO_SIDE,
  });
  if (!data || !jpeg) throw new RuleError('This photo can’t be used. Try another one.');
  const { expenseId } = data;
  const photo = { id: crypto.randomUUID(), jpeg };
  await changePhoto(db, user, expenseId, (tx) =>
    tx
      .insert(billPhotos)
      .values({ expenseId, ...photo })
      .onConflictDoUpdate({ target: billPhotos.expenseId, set: photo }),
  );
}

export async function removePhoto(db: Db, user: User, body: unknown): Promise<void> {
  const { data } = targetSchema.safeParse(body);
  if (!data) throw new RuleError('This request could not be read.');
  checkSameUser(user, data.userId);
  await changePhoto(db, user, data.expenseId, (tx) =>
    tx.delete(billPhotos).where(eq(billPhotos.expenseId, data.expenseId)),
  );
}

/** For whoever is in the expense's group now. */
export async function readPhoto(
  db: Db,
  viewerId: string,
  id: string,
): Promise<Uint8Array<ArrayBuffer> | null> {
  if (!z.uuid().safeParse(id).success) return null;
  const [row] = await db
    .select({ jpeg: billPhotos.jpeg })
    .from(billPhotos)
    .innerJoin(expenses, and(eq(expenses.id, billPhotos.expenseId), eq(expenses.deleted, false)))
    .innerJoin(groups, and(eq(groups.id, expenses.groupId), isNull(groups.deletedAt)))
    .innerJoin(members, and(eq(members.groupId, groups.id), eq(members.removed, false)))
    .where(and(eq(billPhotos.id, id), eq(members.userId, viewerId)));
  return row ? new Uint8Array(row.jpeg) : null;
}
