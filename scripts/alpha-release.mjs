// One release only. Scope and receipt are fixed so retries cannot clear new work.
import { createSql } from "../lib/db.js";

const workspace = "ws-martin";
const receipt = "72585737-2254-47df-a597-4b73ca940f63";

export async function runAlphaReset(sql) {
  const [previous] = await sql`select id from workspace_resets where id=${receipt} and workspace_id=${workspace}`;
  if (previous) return "already applied";
  const [plan] = await sql`
    with inventory as materialized (
      select reset_inventory(w.id) as data from workspaces w
      where w.id=${workspace} and w.suspended_at is null
        and exists (select 1 from workspace_members m where m.workspace_id=w.id
          and lower(m.github_login)='martydamonster' and m.role='owner' and m.suspended_at is null)
        and now() < timestamptz '2026-12-21 04:00:00+00'
    )
    select encode(digest(data::text,'sha256'),'hex') as fingerprint from inventory
    where jsonb_array_length(data->'spaces')=2
      and exists (select 1 from jsonb_array_elements(data->'spaces') s where s->>'slug'='testing')
      and exists (select 1 from jsonb_array_elements(data->'spaces') s
        where s->>'slug' in ('test-fridy-dec-18th','test-friday-dec-18th'))
      and jsonb_array_length(data->'busy')=0
      and not exists(select 1 from jsonb_array_elements(data->'keys') k
        join api_keys a on a.id::text=k #>> '{}' where a.created_at >= timestamptz '2026-12-21 02:25:00+00')
  `;
  if (!plan) throw new Error("Alpha workspace preflight failed. No changes applied.");
  await sql`select apply_workspace_reset(${workspace},'owner-request:alpha-reset',${plan.fingerprint},${receipt}::uuid)`;
  const [check] = await sql`
    select id from workspace_resets where id=${receipt} and workspace_id=${workspace}
      and encode(digest(backup::text,'sha256'),'hex')=${plan.fingerprint}
      and summary=reset_summary(backup)
      and exists (select 1 from admin_audit where id='reset-'||${receipt} and workspace_id=${workspace})
  `;
  if (!check) throw new Error("Check reset receipt before proceeding.");
  return "backup and reset verified";
}

if (process.env.VERCEL_ENV === "production") {
  if (process.env.VERCEL_GIT_COMMIT_REF !== "main" ||
      process.env.VERCEL_GIT_REPO_SLUG !== "agent-space" ||
      process.env.VERCEL_GIT_REPO_OWNER?.toLowerCase() !== "martydamonster") {
    throw new Error("Unexpected release target");
  }
  console.log(await runAlphaReset(createSql()));
}
