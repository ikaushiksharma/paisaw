import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';

const { DATABASE_URL: url, VERCEL_ENV: target } = process.env;

if (target && target !== 'production') {
  // Previews share the live database, which a branch nobody has approved yet must not change.
  console.log('This is a preview, so the database was left alone.');
} else {
  if (!url) throw new Error('Set DATABASE_URL in .env.local first.');
  const db = drizzle(url);
  await migrate(db, { migrationsFolder: 'drizzle' });
  await db.$client.end();
  console.log('The database is up to date.');
}
