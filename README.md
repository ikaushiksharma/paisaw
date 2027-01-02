# Paisaw

Split trip and household expenses with friends. It installs from the browser and works offline. What it does and why is in [docs/PRD.md](docs/PRD.md).

## Run it

1. Copy `.env.example` to `.env.local`, add a Google login key (below) and a `BETTER_AUTH_SECRET`.
2. `npm install`, then `npm run dev`, and open http://localhost:4360. The homepage is at `/` and the app
   itself at `/app`.

Without `DATABASE_URL`, data is kept in `.data/` on your computer. Offline mode is off in development, so
try it with `npm run build && npm start`, which needs a database.

| Command                | What it does                                         |
| ---------------------- | ---------------------------------------------------- |
| `npm run check`        | Types, lint, formatting, tests and a build           |
| `npm run test:browser` | Tries the built app in Chrome, after `npm run build` |
| `npm run db:generate`  | Writes a migration after a change to `db/schema.ts`  |
| `npm run db:migrate`   | Brings the database in `DATABASE_URL` up to date     |

## Put it online

1. **Neon:** create a project in **Singapore** (the region can't be changed later) and copy the pooled
   connection string.
2. **Google login key:** see below.
3. **Vercel:** import the repo and add `DATABASE_URL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and
   `BETTER_AUTH_SECRET`. `vercel.json` sets the region and updates the database on each deploy. The app learns
   its own address from Vercel.

Logging in works on the main address only, not on preview deployments, and those use the same database as the
live app unless you give them another `DATABASE_URL`. A preview never migrates the database: that happens when
the live site is deployed.

### Google login key

1. In [Google Cloud Console](https://console.cloud.google.com/auth/clients), make a project and fill in the app's
   name and your email. Choose **External** as the audience.
2. Under **Clients**, create one of the type **Web application** with these redirect addresses:
   - `http://localhost:4360/api/auth/callback/google`
   - `https://<your-app>.vercel.app/api/auth/callback/google`
3. Copy its ID and secret into the variables above.
4. Under **Audience**, press **Publish app**, so that anyone you invite can sign in.

### Notifications

1. Run `npx web-push generate-vapid-keys` once.
2. In Vercel, add the public key as `NEXT_PUBLIC_VAPID_PUBLIC_KEY` and the private key as `VAPID_PRIVATE_KEY`,
   then redeploy. The public one is built into the app, so it does nothing until then.

Keep the same pair. With a new one, each device gets nothing until the app is opened on it again. Everyone turns
notifications on for themselves, on each device. On an iPhone the app has to be on the Home Screen first. They
are off in development, like offline mode.

They need no scheduled job or queue, so Vercel's free plan is enough: the sync that saves a change also sends
them, after it has answered (`server/push.ts`).

### Usage statistics

Both are optional, and the app works the same without them.

- `NEXT_PUBLIC_GA_ID`: the measurement ID (`G-…`) of a Google Analytics property. Set it for **Production** only, or
  your own testing is counted. Turn off **Enhanced measurement** for it in Google Analytics: it would send
  addresses with invite codes in them. The admin dashboard does that by itself for projects it adds.
- `STATS_TOKEN`: lets the admin dashboard read `/api/stats`, which has only counts (`server/stats.ts`).

Google gets plain screen names and the names of changes from `client/usage.ts`, and nothing else from the app.

## Where things are

| Folder         | What is in it                                                            |
| -------------- | ------------------------------------------------------------------------ |
| `lib/`         | Money, splits, balances, and `apply.ts`: the rules for every change      |
| `client/`      | This device's copy of the data, the queue of unsent changes, and syncing |
| `server/`      | Applies changes to the database with the same rules as the browser       |
| `components/`  | Screens and forms. The homepage is in `landing/`                         |
| `public/sw.js` | Keeps the app's files for offline use, and shows notifications           |

## Made with

- [React Bits](https://reactbits.dev) for some of the moving parts, copied into `components/bits/` with its
  [licence](components/bits/LICENSE.md) (MIT + Commons Clause)
- [Tesseract.js](https://github.com/naptha/tesseract.js) (Apache 2.0) to read bills on the device. A script
  copies it to `public/ocr/` before each run and build
- [Currency-api](https://github.com/fawazahmed0/exchange-api) for the day's exchange rates
- Bricolage Grotesque and DM Sans (SIL Open Font License)
