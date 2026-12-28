import { RuleError } from '@/lib/split';
import { removeSubscription, saveSubscription, subscriptionSchema } from '@/server/push';
import { respond } from '@/server/respond';

/** Turns on notifications for one browser. */
export function POST(request: Request) {
  return respond(async (db, user) => {
    const body = subscriptionSchema.safeParse(await request.json().catch(() => null));
    if (!body.success) throw new RuleError('This browser’s notifications aren’t supported.');
    await saveSubscription(db, user.id, body.data);
    return {};
  });
}

/** Turns them off again. */
export function DELETE(request: Request) {
  return respond(async (db, user) => {
    const body = subscriptionSchema
      .pick({ endpoint: true })
      .safeParse(await request.json().catch(() => null));
    if (!body.success) throw new RuleError('This request could not be read.');
    await removeSubscription(db, user.id, body.data.endpoint);
    return {};
  });
}
