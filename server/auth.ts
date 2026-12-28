import { betterAuth } from 'better-auth/minimal';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { nextCookies } from 'better-auth/next-js';
import { type Db, getDb } from '../db/client.ts';
import * as schema from '../db/schema.ts';

const DAY = 24 * 60 * 60;

/** Vercel tells the app its own address, so only other hosts need BETTER_AUTH_URL. */
export function siteUrl(): string {
  const { BETTER_AUTH_URL, VERCEL_PROJECT_PRODUCTION_URL } = process.env;
  if (BETTER_AUTH_URL) return BETTER_AUTH_URL;
  return VERCEL_PROJECT_PRODUCTION_URL ? `https://${VERCEL_PROJECT_PRODUCTION_URL}` : 'http://localhost:4360';
}

/** Google's own keys are of no use after signing in, so they are never saved. */
const withoutTokens = async <Account extends object>(account: Account) => ({
  data: { ...account, accessToken: null, refreshToken: null, idToken: null },
});

export function createAuth(db: Db) {
  return betterAuth({
    appName: 'Paisaw',
    baseURL: siteUrl(),
    database: drizzleAdapter(db, { provider: 'pg', schema, usePlural: true }),
    user: { fields: { image: 'imageUrl' } },
    socialProviders: {
      google: {
        clientId: process.env.GOOGLE_CLIENT_ID ?? '',
        clientSecret: process.env.GOOGLE_CLIENT_SECRET ?? '',
        prompt: 'select_account',
      },
    },
    session: {
      // Long enough that a phone left alone between two trips is still signed in.
      expiresIn: 90 * DAY,
      updateAge: DAY,
      // Saves asking the database who is calling on every sync.
      cookieCache: { enabled: true, maxAge: 5 * 60 },
    },
    databaseHooks: {
      user: {
        create: {
          before: async (user) => ({ data: { ...user, name: (user.name || 'Friend').slice(0, 60) } }),
        },
      },
      account: { create: { before: withoutTokens }, update: { before: withoutTokens } },
    },
    // Friends see each other's name and picture, so both come from Google and nowhere else.
    disabledPaths: ['/update-user'],
    // Friends often sign in together, from one Wi-Fi. The default allows 3 in 10 seconds.
    rateLimit: { customRules: { '/sign-in/social': { window: 10, max: 20 } } },
    telemetry: { enabled: false },
    // Lets a sync renew the login cookie. It has to be last.
    plugins: [nextCookies()],
  });
}

let auth: Promise<ReturnType<typeof createAuth>> | undefined;

export function getAuth() {
  auth ??= getDb().then(createAuth);
  return auth;
}
