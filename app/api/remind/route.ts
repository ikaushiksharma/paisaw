import { remind } from '@/server/remind';
import { respond } from '@/server/respond';

/** Notifies someone that they owe you money. */
export function POST(request: Request) {
  return respond(async (db, user) => remind(db, user, await request.json().catch(() => null)));
}
