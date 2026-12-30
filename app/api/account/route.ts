import { headers } from 'next/headers';
import { deleteAccount } from '@/server/account';
import { getAuth } from '@/server/auth';
import { respond } from '@/server/respond';

/** Deletes your account, and takes the login cookies off this browser. */
export function DELETE(request: Request) {
  return respond(async (db, user) => {
    await deleteAccount(db, user, await request.json().catch(() => null));
    await (await getAuth()).api.signOut({ headers: await headers() });
    return {};
  });
}
