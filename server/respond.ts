import { type Db, getDb } from '../db/client.ts';
import { RuleError } from '../lib/split.ts';
import type { User } from '../lib/types.ts';
import { SignInError } from './same-user.ts';
import { getUser } from './user.ts';

/** Runs an API handler for the signed-in person and turns its result or refusal into a response. */
export async function respond(handler: (db: Db, user: User) => Promise<unknown>): Promise<Response> {
  try {
    const user = await getUser();
    if (!user) throw new SignInError('Please sign in.');
    return Response.json(await handler(await getDb(), user));
  } catch (error) {
    if (error instanceof SignInError) return Response.json({ error: error.message }, { status: 401 });
    if (error instanceof RuleError) return Response.json({ error: error.message }, { status: 400 });
    throw error;
  }
}

/** Answers with a JPEG that the signed-in person may see. A new one gets a new address, so it never changes. */
export async function respondJpeg(
  read: (db: Db, user: User) => Promise<Uint8Array<ArrayBuffer> | null>,
): Promise<Response> {
  const user = await getUser();
  if (!user) return new Response(null, { status: 401 });
  const jpeg = await read(await getDb(), user);
  if (!jpeg) return new Response(null, { status: 404 });
  return new Response(jpeg, {
    headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=31536000, immutable' },
  });
}
