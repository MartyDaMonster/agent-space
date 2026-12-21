import { randomUUID } from "node:crypto";
import { getSql } from "./db.js";
import { writeActor } from "./workspace-session.js";
import { adminWindowState, requireFreshAuth, sessionClock, subjectFor } from "./session-policy.js";

export async function resetOwner(session) {
  const user = session?.user;
  if (
    !user ||
    user.adminBlock ||
    adminWindowState({
      now: sessionClock(),
      start: user.sessionStart,
      adminSeen: user.adminSeen
    }) !== "ok"
  )
    return null;
  const gate = await writeActor(session);
  if (!gate.ok || gate.actor.role !== "owner") return null;
  return { workspace: gate.actor.workspaceId, actor: user.email || subjectFor(user) };
}

export async function previewReset(session) {
  const owner = await resetOwner(session);
  if (!owner) return { error: "Only an active workspace owner can reset this workspace." };
  const sql = getSql();
  const [plan] = await sql`
    with inventory as materialized (
      select name,slug,reset_inventory(id) as data from workspaces
      where id=${owner.workspace} and suspended_at is null
    )
    select name,slug,reset_summary(data) as counts,
      encode(digest(data::text,'sha256'),'hex') as fingerprint,
      array(select item->>'name' from jsonb_array_elements(data->'spaces') item) as spaces,
      array(select item->>'name' from jsonb_array_elements(data->'bots') item) as bots
    from inventory`;
  return plan ? { ...plan, receipt: randomUUID() } : { error: "Workspace unavailable." };
}

export async function commitReset(session, input) {
  const fresh = requireFreshAuth(session);
  if (!fresh.ok) return { error: fresh.error, reauth: true };
  const plan = await previewReset(session);
  if (plan.error) return plan;
  if (input.confirmation !== "RESET " + plan.slug)
    return { ...plan, error: "Enter the exact confirmation below." };
  if (plan.fingerprint !== input.fingerprint)
    return { ...plan, error: "The workspace changed. Check the new totals before continuing." };
  if (plan.counts.busy) return { ...plan, error: "Finish active helper work before resetting." };
  if (!Object.values(plan.counts).some(Boolean)) return { error: "There is nothing to reset." };
  const owner = await resetOwner(session);
  if (!owner) return { error: "Workspace unavailable." };
  const sql = getSql();
  const receipt = randomUUID();
  const [row] =
    await sql`select apply_workspace_reset(${owner.workspace},${owner.actor},${plan.fingerprint},${receipt}::uuid) as counts`;
  return { done: true, receipt, counts: row.counts };
}
