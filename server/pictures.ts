import { and, eq, exists, inArray, isNull, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { z } from 'zod';
import type { Db } from '../db/client.ts';
import { groups, members, pictures, users } from '../db/schema.ts';
import { PICTURE_SIZE, pictureUrl } from '../lib/picture.ts';
import { RuleError } from '../lib/split.ts';
import type { User } from '../lib/types.ts';
import { jpegSchema, readJpeg } from './jpeg.ts';
import { checkSameUser } from './same-user.ts';

/** The browser sends about 20 KB. This leaves room for a busy photo, and none for anything else. */
const MAX_BYTES = 100_000;

const removalSchema = z.object({ userId: z.string() });
const pictureSchema = removalSchema.extend({
  jpeg: jpegSchema(MAX_BYTES),
});

const isSquare = (width: number, height: number) => width === PICTURE_SIZE && height === PICTURE_SIZE;

/** Checks what the browser sent, then saves it. */
export async function changePicture(db: Db, user: User, body: unknown): Promise<string> {
  const { data } = pictureSchema.safeParse(body);
  if (data) checkSameUser(user, data.userId);
  const jpeg = await readJpeg(data?.jpeg, { bytes: MAX_BYTES, pixels: PICTURE_SIZE ** 2, fits: isSquare });
  if (!jpeg) throw new RuleError('This picture can’t be used. Try another one.');
  return savePicture(db, user.id, jpeg);
}

export async function undoPicture(db: Db, user: User, body: unknown): Promise<string | null> {
  const { data } = removalSchema.safeParse(body);
  if (!data) throw new RuleError('This request could not be read.');
  checkSameUser(user, data.userId);
  return removePicture(db, user.id);
}

/** Every group they are or were in shows it, so browsers have to fetch those again. */
async function showPicture(tx: Db, userId: string, imageUrl: string | null): Promise<void> {
  await tx.update(users).set({ imageUrl, updatedAt: new Date() }).where(eq(users.id, userId));
  const theirs = tx.select({ id: members.groupId }).from(members).where(eq(members.userId, userId));
  // Locked in the same order every time, so that two people doing this at once don't block each other.
  const locked = await tx
    .select({ id: groups.id })
    .from(groups)
    .where(inArray(groups.id, theirs))
    .orderBy(groups.id)
    .for('update');
  if (locked.length === 0) return;
  await tx
    .update(groups)
    .set({ version: sql`${groups.version} + 1` })
    .where(
      inArray(
        groups.id,
        locked.map(({ id }) => id),
      ),
    );
}

/** Saves someone's own picture in place of the one they had, and returns its address. */
export function savePicture(db: Db, userId: string, jpeg: Uint8Array): Promise<string> {
  return db.transaction(async (tx) => {
    // Locked, so that two at once can't take each other's picture for the one from Google. A full lock
    // could deadlock with a sync that is adding this person to a group.
    const [user] = await tx
      .select({ imageUrl: users.imageUrl })
      .from(users)
      .where(eq(users.id, userId))
      .for('no key update');
    const id = crypto.randomUUID();
    await tx
      .insert(pictures)
      .values({ userId, id, jpeg, originalUrl: user?.imageUrl ?? null })
      // The original stays what it was the first time.
      .onConflictDoUpdate({ target: pictures.userId, set: { id, jpeg } });
    await showPicture(tx, userId, pictureUrl(id));
    return pictureUrl(id);
  });
}

/** Goes back to the picture from Google, if there was one, and returns the address now in use. */
export function removePicture(db: Db, userId: string): Promise<string | null> {
  return db.transaction(async (tx) => {
    const [user] = await tx
      .select({ imageUrl: users.imageUrl })
      .from(users)
      .where(eq(users.id, userId))
      .for('no key update');
    const [removed] = await tx.delete(pictures).where(eq(pictures.userId, userId)).returning();
    if (!removed) return user?.imageUrl ?? null;
    await showPicture(tx, userId, removed.originalUrl);
    return removed.originalUrl;
  });
}

/**
 * For the person themselves, and for whoever is in a group that shows it. That includes groups the person
 * has left, where they are still on old expenses.
 */
export async function readPicture(
  db: Db,
  viewerId: string,
  id: string,
): Promise<Uint8Array<ArrayBuffer> | null> {
  if (!z.uuid().safeParse(id).success) return null;
  const viewer = alias(members, 'viewer');
  const shared = db
    .select({ id: members.id })
    .from(members)
    .innerJoin(groups, and(eq(groups.id, members.groupId), isNull(groups.deletedAt)))
    .innerJoin(viewer, eq(viewer.groupId, members.groupId))
    .where(and(eq(members.userId, pictures.userId), eq(viewer.userId, viewerId), eq(viewer.removed, false)));
  const [row] = await db
    .select({ jpeg: pictures.jpeg })
    .from(pictures)
    .where(and(eq(pictures.id, id), or(eq(pictures.userId, viewerId), exists(shared))));
  return row ? new Uint8Array(row.jpeg) : null;
}
