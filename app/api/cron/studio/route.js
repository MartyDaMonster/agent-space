import { getSql } from "@/lib/db";
import { expire, routeJob } from "@/lib/studio";
export async function GET(req) {
  if (!process.env.CRON_SECRET || req.headers.get("authorization") !== "Bearer " + process.env.CRON_SECRET)
    return new Response(null, { status: 401 });
  const sql = getSql();
  const spaces =
    await sql`select distinct space_id from studio_jobs where state in ('offered','working','ready') and (expires_at<=now() or not exists(select 1 from studio_available a where a.id=studio_jobs.worker))`;
  for (const row of spaces) await expire(row.space_id);
  const pending =
    await sql`select id,space_id from studio_jobs where state='waiting' order by updated_at limit 20`;
  for (const j of pending) {
    if (!(await routeJob(j.space_id, j.id)))
      await sql`update studio_jobs set updated_at=now() where id=${j.id} and state='waiting'`;
  }
  await sql`delete from studio_grants where coalesce(refresh_until,code_until)<now()`;
  return Response.json({ checked: pending.length });
}
