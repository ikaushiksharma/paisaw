import { and, eq, inArray } from 'drizzle-orm';
import { sendNotification, WebPushError } from 'web-push';
import { z } from 'zod';
import type { Db } from '../db/client.ts';
import { pushSubscriptions } from '../db/schema.ts';
import type { Notice } from '../lib/notices.ts';
import { siteUrl } from './auth.ts';

/** The browsers' own push services. The server calls this address, so it can't be just anything. */
const PUSH_HOSTS =
  /(^|\.)(googleapis\.com|google\.com|push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com|push\.helium\.computer)$/;
const key = z.base64url().min(1).max(200);

export const subscriptionSchema = z.object({
  endpoint: z.url({ protocol: /^https$/, hostname: PUSH_HOSTS }).max(2000),
  keys: z.object({ p256dh: key, auth: key }),
});
type Subscription = z.infer<typeof subscriptionSchema>;

/** One browser has one address. It belongs to whoever turned notifications on there last. */
export async function saveSubscription(db: Db, userId: string, { endpoint, keys }: Subscription) {
  const values = { userId, p256dh: keys.p256dh, auth: keys.auth };
  await db
    .insert(pushSubscriptions)
    .values({ endpoint, ...values })
    .onConflictDoUpdate({ target: pushSubscriptions.endpoint, set: values });
}

export async function removeSubscription(db: Db, userId: string, endpoint: string) {
  await db
    .delete(pushSubscriptions)
    .where(and(eq(pushSubscriptions.userId, userId), eq(pushSubscriptions.endpoint, endpoint)));
}

/**
 * Sends each notice to all of that person's devices. One that fails is not sent again. Returns how many a
 * push service accepted.
 */
export async function sendNotices(db: Db, notices: Notice[], send = sendNotification): Promise<number> {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (notices.length === 0 || !publicKey || !privateKey) return 0;

  const people = [...new Set(notices.map((notice) => notice.userId))];
  const devices = await db.select().from(pushSubscriptions).where(inArray(pushSubscriptions.userId, people));
  const site = siteUrl();
  const options = {
    // Push services want a way to reach the sender, and refuse localhost.
    vapidDetails: {
      subject: site.startsWith('https:') ? site : 'mailto:nobody@example.com',
      publicKey,
      privateKey,
    },
    // Otherwise a phone that is asleep may hold it back for a long time.
    urgency: 'high' as const,
    timeout: 10_000,
  };

  let sent = 0;
  const gone = new Set<string>();
  await Promise.all(
    notices.flatMap(({ userId, ...message }) =>
      devices
        .filter((device) => device.userId === userId)
        .map(async ({ endpoint, p256dh, auth }) => {
          try {
            await send({ endpoint, keys: { p256dh, auth } }, JSON.stringify(message), options);
            sent += 1;
          } catch (error) {
            const status = error instanceof WebPushError ? error.statusCode : 0;
            // Turned off in that browser, or the app was removed.
            if (status === 404 || status === 410) gone.add(endpoint);
            else console.warn('A notification was not sent:', status || error);
          }
        }),
    ),
  );
  if (gone.size > 0) {
    await db.delete(pushSubscriptions).where(inArray(pushSubscriptions.endpoint, [...gone]));
  }
  return sent;
}
