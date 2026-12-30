import assert from 'node:assert/strict';
import { after, beforeEach, mock, test } from 'node:test';
import { eq, sql } from 'drizzle-orm';
import { openLocalDb } from '../db/local.ts';
import { accounts, users } from '../db/schema.ts';
import { createAuth, refreshLogin } from './auth.ts';

process.env.GOOGLE_CLIENT_ID = 'test-id';
process.env.GOOGLE_CLIENT_SECRET = 'test-secret';
process.env.BETTER_AUTH_SECRET = 'only-for-these-tests-and-nowhere-else';

const SITE = 'http://localhost:4360';
const db = await openLocalDb();
const auth = createAuth(db);
after(() => db.$client.close());

type Profile = { sub: string; email: string; email_verified: boolean; name?: string; picture?: string };
const asha: Profile = {
  sub: 'g1',
  email: 'Asha@example.com',
  email_verified: true,
  name: 'Asha',
  picture: 'https://p/a',
};

const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
const cookiesOf = (response: Response) =>
  response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(';')[0])
    .join('; ');

const post = (path: string, body: object, headers: Record<string, string> = {}) =>
  auth.handler(
    new Request(`${SITE}/api/auth/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: SITE, ...headers },
      body: JSON.stringify(body),
    }),
  );

const leave = (callbackURL: string) =>
  post('sign-in/social', { provider: 'google', callbackURL, errorCallbackURL: '/sign-in' });

/** Goes to Google and back as this person. */
async function signIn(profile: Profile) {
  const left = await leave('/app?g=1');
  assert.equal(left.status, 200);
  const { url } = (await left.json()) as { url: string };
  const google = new URL(url);
  assert.equal(google.origin, 'https://accounts.google.com');
  assert.equal(google.searchParams.get('redirect_uri'), `${SITE}/api/auth/callback/google`);

  mock.method(globalThis, 'fetch', async (input: RequestInfo | URL) => {
    assert.match(
      input instanceof Request ? input.url : String(input),
      /^https:\/\/oauth2\.googleapis\.com\/token/,
    );
    return Response.json({
      access_token: 'secret-access',
      refresh_token: 'secret-refresh',
      expires_in: 3600,
      token_type: 'Bearer',
      id_token: `${encode({ alg: 'RS256' })}.${encode({ iss: 'https://accounts.google.com', aud: 'test-id', ...profile })}.x`,
    });
  });
  const back = await auth.handler(
    new Request(`${SITE}/api/auth/callback/google?code=abc&state=${google.searchParams.get('state')}`, {
      headers: { Cookie: cookiesOf(left) },
    }),
  );
  mock.restoreAll();
  return { goesTo: back.headers.get('location') ?? '', cookie: cookiesOf(back) };
}

const whoIs = async (cookie: string) =>
  (await auth.api.getSession({ headers: new Headers({ Cookie: cookie }) }))?.user;

beforeEach(() => db.execute(sql`truncate users cascade`));

test('a first login makes a person, and Google’s tokens are not kept', async () => {
  const { goesTo, cookie } = await signIn(asha);
  assert.match(goesTo, /\/app\?g=1$/);
  const user = await whoIs(cookie);
  assert.equal(user?.name, 'Asha');
  assert.equal(user?.image, 'https://p/a');
  const [account] = await db.select().from(accounts);
  assert.equal(account?.accountId, 'g1');
  assert.deepEqual([account?.accessToken, account?.refreshToken, account?.idToken], [null, null, null]);

  const again = await signIn(asha);
  assert.equal((await whoIs(again.cookie))?.id, user?.id, 'a second login is the same person');
  const [after2] = await db.select().from(accounts);
  assert.equal(after2?.accessToken, null);
});

test('refreshing the login takes the newest picture and doesn’t put an old one back', async () => {
  const { cookie } = await signIn(asha);
  // Another device has changed it since.
  await db.update(users).set({ imageUrl: '/api/picture/new' });
  assert.equal((await whoIs(cookie))?.image, 'https://p/a', 'the cookie has a copy');

  const { headers } = await refreshLogin(auth, new Headers({ Cookie: cookie }));
  const token = cookie.split('; ').filter((part) => !part.includes('session_data'));
  const fresh = [...token, cookiesOf(new Response(null, { headers }))].join('; ');
  assert.match(fresh, /session_data/);
  await db.update(users).set({ imageUrl: '/api/picture/newer' });
  assert.equal((await whoIs(fresh))?.image, '/api/picture/new', 'the new copy is in the cookie');
  const [user] = await db.select().from(users);
  assert.equal(user?.imageUrl, '/api/picture/newer', 'the database is left alone');
});

test('someone from the old login keeps their ID once their email is linked', async () => {
  const old = { id: 'user_old', name: 'Asha', email: 'user_old@old-login.invalid' };
  await db.insert(users).values(old);
  const stranger = await signIn({ ...asha, sub: 'g2', email: 'ravi@example.com' });
  assert.notEqual((await whoIs(stranger.cookie))?.id, old.id);

  await db.update(users).set({ email: 'asha@example.com', emailVerified: true }).where(eq(users.id, old.id));
  const { cookie } = await signIn(asha);
  assert.equal((await whoIs(cookie))?.id, old.id);
});

test('an email that Google has not checked can’t open someone else’s account', async () => {
  const mine = await signIn(asha);
  const id = (await whoIs(mine.cookie))?.id;
  const { goesTo, cookie } = await signIn({ ...asha, sub: 'g3', email_verified: false });
  assert.match(goesTo, /\/sign-in\?.*error=/);
  assert.notEqual((await whoIs(cookie))?.id, id);
});

test('signing out ends the session, and a login can’t be sent to another site', async () => {
  const { cookie } = await signIn(asha);
  assert.equal((await post('sign-out', {}, { Cookie: cookie })).status, 200);
  const token = cookie.split('; ').find((part) => part.startsWith('better-auth.session_token'));
  assert.equal(await whoIs(token ?? ''), undefined);
  assert.equal((await leave('https://evil.example')).status, 403);
  assert.equal((await post('update-user', { name: 'Ravi' }, { Cookie: cookie })).status, 404);
});

test('signing out still clears the cookies when the account was just deleted', async () => {
  const { cookie } = await signIn(asha);
  await db.delete(users);
  const response = await post('sign-out', {}, { Cookie: cookie });
  assert.equal(response.status, 200);
  const cleared = response.headers.getSetCookie().filter((item) => /Max-Age=0/i.test(item));
  assert.ok(cleared.some((item) => item.startsWith('better-auth.session_token=;')));
  assert.ok(cleared.some((item) => item.startsWith('better-auth.session_data=;')));
});
