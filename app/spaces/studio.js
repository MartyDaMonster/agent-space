"use server";
import { randomUUID } from "node:crypto";
import { auth } from "@/auth";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { boardAccess, workspaceIdForSession, workspaceRole } from "@/lib/workspace-session";
import { viewerFromSession } from "@/lib/spaces";
import { getSql } from "@/lib/db";
import { spaceAccess } from "@/lib/space-access";
import { finishGeneral, approve, expire, routeJob, runTool } from "@/lib/studio";
import { frame, seal } from "@/lib/studio-rules";

export async function studioAction(data) {
  const read = (k) => String(data.get(k) || "").trim();
  const session = await auth();
  if ((await boardAccess(session)) !== "ok") redirect("/login");
  const ws = await workspaceIdForSession(session),
    role = await workspaceRole(session, ws);
  const email = session.user.email?.toLowerCase();
  const access = await spaceAccess(viewerFromSession(session, ws, role), read("slug"));
  if (!email || !access.ok || access.space.archivedAt || !["owner", "member"].includes(role)) redirect("/");
  const name = (session.user.name || "Team member").split("@")[0].slice(0, 60);
  const sql = getSql(),
    space = access.space.id,
    action = read("intent") || read("operation") || read("action"),
    path = "/s/" + access.space.slug;
  const personal = ["save", "revoke", "pause", "resume", "clear"].includes(action);
  const back = path + "?tab=" + (personal ? "people" : "work");
  function fail(msg = "This job changed or is unavailable. Refresh and check your limits.") {
    redirect(back + "&notice=" + encodeURIComponent(msg));
  }
  const helper = read("helper"),
    id = read("id"),
    revision = Number(read("revision"));
  if (personal) {
    if (role !== "owner") fail();
    if (action === "save") {
      const bot = read("bot"),
        start = Number(read("start")),
        end = Number(read("end")),
        cap = Number(read("cap"));
      const sandbox = frame(read("sandbox")),
        auto = read("auto") === "on";
      if (
        ![start, end, cap].every(Number.isInteger) ||
        start < 0 ||
        end > 24 ||
        start >= end ||
        cap < 1 ||
        cap > 10
      )
        fail("Check your hours and daily limit.");
      if (auto && !sandbox) fail("Automatic approval requires a specific Figma sandbox node.");
      const check = await spaceAccess({ kind: "bot", workspaceId: ws, slug: bot }, space, { byId: true });
      if (!check.ok) fail("Add your bot to this space first.");
      const [old] =
        await sql`select id from studio_helpers where space_id=${space} and workspace_id=${ws} and bot_slug=${bot} and owner_email=${email}`;
      const key = old?.id || randomUUID();
      let box = null;
      if (read("url") || read("secret")) {
        try {
          box = seal(key, read("url"), read("secret"));
        } catch {
          fail("Check the Anthropic Fire URL and token. The server also needs its encryption key.");
        }
      }
      await sql`insert into studio_limits(owner_email,cap) values(${email},${cap}) on conflict(owner_email) do update set cap=excluded.cap`;
      const [ok] =
        await sql`insert into studio_helpers(id,space_id,workspace_id,bot_slug,owner_email,owner_name,enabled,mode,sandbox,start_hour,end_hour,trigger_box)
 values(${key},${space},${ws},${bot},${email},${name},${read("enabled") === "on"},${auto ? "auto" : "ask"},${sandbox},${start},${end},${box})
 on conflict(space_id,workspace_id,bot_slug) do update set enabled=excluded.enabled,mode=excluded.mode,sandbox=excluded.sandbox,
 start_hour=excluded.start_hour,end_hour=excluded.end_hour,trigger_box=coalesce(excluded.trigger_box,studio_helpers.trigger_box)
 where studio_helpers.id=excluded.id and studio_helpers.owner_email=excluded.owner_email returning id`;
      if (!ok) fail("Another owner manages this helper.");
    } else if (action === "pause" || action === "resume") {
      await sql`update studio_limits set paused=${action === "pause"},skip_day=null where owner_email=${email}`;
    } else if (action === "clear") {
      await sql`update studio_helpers set trigger_box=null where id=${helper} and owner_email=${email} and workspace_id=${ws} and space_id=${space}`;
    } else {
      await sql`delete from studio_helpers where id=${helper} and owner_email=${email} and workspace_id=${ws} and space_id=${space}`;
    }
  } else if (action === "new") {
    const general = read("kind") === "general",
      capacity = ["capacity", "claudes"].includes(helper),
      title = read("title"),
      brief = read("brief"),
      source = general ? "" : frame(read("source")),
      destination = general ? "" : frame(read("destination"));
    if (
      !title ||
      title.length > 120 ||
      !brief ||
      brief.length > 2000 ||
      (!general && (!source || !destination || source === destination))
    )
      fail(
        general ? "Add a title and brief." : "Use distinct Figma node links and include the remaining work.",
      );
    if (!capacity && !helper) fail("Choose a team or assistant.");
    if (helper && !capacity) {
      const [available] =
        await sql`select id from studio_available where id=${helper} and space_id=${space} and (${general} or owner_email<>${email})`;
      if (!available) fail("Choose another teammate.");
    }
    const post = read("post");
    if (
      post &&
      !(
        await sql`select id from posts where space_id=${space} and id=${post} and hidden_at is null and deleted_at is null`
      ).length
    )
      fail();
    const job = read("submission") || randomUUID();
    if (!/^[a-f0-9-]{36}$/.test(job)) fail();
    const [created] =
      await sql`insert into studio_jobs(id,space_id,requester,requested_by,title,brief,source_url,destination,due,post_id,target,general,by_capacity,claude_only)
 values(${job},${space},${email},${name},${title},${brief},${source},${destination},${read("due").slice(0, 80)},${post || null},${capacity ? null : helper || null},${general},${capacity},${helper === "claudes"}) on conflict(id) do nothing returning id`;
    if (created) await routeJob(space, job);
  } else {
    await expire(space);
    const [j] =
      await sql`select j.*,h.owner_email from studio_jobs j left join studio_available h on h.id=j.worker
 where j.id=${id} and j.space_id=${space} and j.revision=${revision}`;
    if (!j) fail("This task has changed. Open the latest request.");
    const mine = j.requester === email,
      assigned = j.owner_email === email && role === "owner";
    if (assigned && action === "approve" && j.state === "offered") {
      if (!(await approve(space, id, revision, j.worker, email)))
        fail("Check your availability, daily limit and offer expiry.");
    } else if (assigned && action === "manual" && j.state === "ready") {
      await runTool(j.worker, "claim", { id, revision }).catch(() => fail());
    } else if (
      assigned &&
      j.state === "working" &&
      ["block", "submit_for_review", "checkpoint"].includes(action)
    ) {
      if (j.general) {
        if (!(await finishGeneral(space, id, revision, email, action, read("note"))))
          fail("Include the result or blocker and check the job is still active.");
      } else
        try {
          await runTool(j.worker, action, {
            id,
            revision,
            lease: j.lease,
            note: read("note"),
            draft: read("draft"),
          });
        } catch {
          fail("Check your lease and draft link. Use a new frame in the destination file.");
        }
    } else {
      let state,
        reset = false;
      if (mine && j.state === "review" && action === "accept") state = "done";
      if (mine && ["review", "blocked"].includes(j.state) && action === "changes" && read("note")) {
        state = "waiting";
        reset = true;
      }
      if (mine && j.state === "waiting" && action === "retry") {
        state = "waiting";
        reset = true;
      }
      if (assigned && ["ready", "offered"].includes(j.state) && ["decline", "skip"].includes(action))
        state = "waiting";
      if (mine && ["waiting", "offered", "ready", "blocked"].includes(j.state) && action === "cancel")
        state = "cancelled";
      if (!state) {
        if (!action) fail("Select an action and try again.");
        if (!assigned && !mine) fail("Only the assigned owner can do this.");
        if (!assigned && action === "approve") fail("Open this job as the owner of the selected assistant.");
        fail("This action is unavailable for the current task status.");
      }
      const note = read("note").slice(0, 1000);
      const [changed] =
        await sql`update studio_jobs set state=${state},revision=revision+1,lease=null,expires_at=null,updated_at=now(),
 note=coalesce(nullif(${note},''),note),history=history||jsonb_build_array(${name + " · " + action + " " + note}::text),
 declined=case when ${reset} then '{}'::text[] when ${["decline", "skip"].includes(action)} then array_append(declined,worker) else declined end,
 target=case when ${reset} then null else target end,worker=case when ${state === "waiting"} then null else worker end,
 worker_name=case when ${state === "waiting"} then null else worker_name end
 where id=${id} and state=${j.state} and revision=${revision} returning id`;
      if (!changed) fail();
      if (action === "skip")
        await sql`update studio_limits set skip_day=(now() at time zone 'Australia/Sydney')::date where owner_email=${email}`;
      if (state === "waiting") await routeJob(space, id);
    }
  }
  revalidatePath(path);
  const focus = action === "new" ? read("submission") : id;
  return back + "&updated=" + Date.now() + (focus ? "#job-" + encodeURIComponent(focus) : "");
}
