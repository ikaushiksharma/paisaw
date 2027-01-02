import { getDb } from '@/db/client';
import { readStats } from '@/server/stats';

const MAX_DAYS = 365;

/** Counts for the admin dashboard, which sends STATS_TOKEN. Without one set, nobody gets in. */
export async function GET(request: Request) {
  const token = process.env.STATS_TOKEN;
  if (!token || request.headers.get('authorization') !== `Bearer ${token}`)
    return new Response(null, { status: 401 });
  const asked = Number(new URL(request.url).searchParams.get('days'));
  const days = Number.isInteger(asked) && asked > 0 ? Math.min(asked, MAX_DAYS) : 28;
  return Response.json(
    { stats: await readStats(await getDb(), days) },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
