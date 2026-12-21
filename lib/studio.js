import { randomUUID } from "node:crypto";
import { getSql } from "./db.js";
import { fire, validDraft } from "./studio-rules.js";

// A timed-out writer could already have modified Figma. Never reassign that job implicitly.
export async function expire(space) {
  const sql = getSql();
  await sql`update studio_jobs set state=case when state='working' then 'blocked' else 'waiting' end,
 note=case when state='working' and general then 'Check for existing work before resuming.' when state='working' then 'Check Figma for an existing draft before resuming.' else 'Previous offer expired.' end,
 declined=case when state='working' then declined else array_append(declined,worker) end,
 worker=case when state='working' then worker end, lease=null, expires_at=null, revision=revision+1, updated_at=now()
 where space_id=${space} and state in ('offered','ready','working') and (expires_at<=now() or not exists(select 1 from studio_available a where a.id=studio_jobs.worker))`;
}
export async function finishGeneral(space, id, revision, email, action, result) {
  const note = result.trim();
  if (!note || note.length > 8000 || !["submit_for_review", "block"].includes(action)) return false;
  const sql = getSql();
  const [saved] = await sql`update studio_jobs j set state=${action === "block" ? "blocked" : "review"},
    note=${note},updated_at=now(),expires_at=null,history=history||jsonb_build_array(${note}::text)
    from studio_available h where j.worker=h.id and h.owner_email=${email} and j.space_id=h.space_id
    and j.space_id=${space} and j.id=${id} and j.revision=${revision} and j.general
    and j.state='working' and j.expires_at>now() returning j.id`;
  return !!saved;
}

export async function routeJob(space, id) {
  const sql = getSql();
  const [offer] = await sql`with candidate as (
 select h.id,h.owner_name,h.bot_name,h.mode,h.sandbox,j.destination,h.connected
 from studio_jobs j join studio_available h on h.space_id=j.space_id
 join studio_limits budget on budget.owner_email=h.owner_email
 join bots b on b.workspace_id=h.workspace_id and b.slug=h.bot_slug
 where j.space_id=${space} and j.id=${id} and j.state='waiting'
 and (not j.claude_only or b.platform='claude')
 and budget.skip_day is distinct from (now() at time zone 'Australia/Sydney')::date
 and (not j.by_capacity or (not exists (
   select 1 from studio_jobs busy join studio_helpers x on busy.worker=x.id
   where x.owner_email=h.owner_email and busy.state in ('offered','ready','working') and busy.expires_at>now()
 )))
 and h.enabled and not h.paused and h.in_hours and h.spent<h.cap
 and (h.owner_email<>j.requester or (j.general and j.target=h.id)) and (j.target is null or j.target=h.id)
 and not(h.id=any(j.declined))
 order by case when j.by_capacity then h.spent::numeric/h.cap end,
 case when j.by_capacity then (select count(*) from studio_jobs recent join studio_helpers rh on rh.id=recent.worker
 where rh.owner_email=h.owner_email and recent.state in ('review','done','blocked')
 and recent.updated_at>now()-interval '7 days') end, (select max(x.last_offer) from studio_helpers x where x.owner_email=h.owner_email) nulls first,h.id limit 1 for update of budget skip locked
 ), offered as (
 update studio_jobs j set worker=c.id,worker_name=c.bot_name||' · '||c.owner_name,
 state='offered',updated_at=now(),expires_at=now()+interval '2 hours',revision=revision+1,
 history=history||jsonb_build_array('Offered to '||c.bot_name||' · '||c.owner_name)
 from candidate c where j.id=${id} and j.state='waiting' returning j.*
 )
 update studio_helpers h set last_offer=now() from offered o where h.id=o.worker returning h.id,h.mode,h.sandbox,o.destination,o.revision,o.by_capacity,o.general`;
  if (offer?.mode === "auto" && !offer.by_capacity && !offer.general && offer.sandbox === offer.destination)
    await approve(space, id, offer.revision, offer.id, null);
  return offer;
}

// The job lock and the owner's shared daily budget are acquired in one statement.
export async function approve(space, id, revision, helper, email) {
  const sql = getSql();
  const [job] = await sql`with pending as (
 select j.id,h.owner_email from studio_jobs j join studio_available h on h.id=j.worker and h.space_id=j.space_id
 where j.space_id=${space} and j.id=${id} and j.state='offered' and j.revision=${revision}
 and j.worker=${helper} and h.enabled and h.in_hours and j.expires_at>now()
 and (h.owner_email=${email} or (${email}::text is null and not j.general and not j.by_capacity and h.mode='auto' and h.sandbox=j.destination and split_part(h.sandbox,'/',5)=split_part(j.source_url,'/',5) and h.connected and h.checked_at is not null))
 for update of j
 ), budget as (
 update studio_limits l set used=case when day=(now() at time zone 'Australia/Sydney')::date then used+1 else 1 end,
 day=(now() at time zone 'Australia/Sydney')::date
 from pending p where l.owner_email=p.owner_email and not l.paused and l.skip_day is distinct from (now() at time zone 'Australia/Sydney')::date
 and (day is distinct from (now() at time zone 'Australia/Sydney')::date or used<cap) returning p.id
 )
 update studio_jobs j set state=case when j.general then 'working' else 'ready' end,expires_at=now()+case when j.general then interval '8 hours' else interval '2 hours' end,updated_at=now(),dispatch=null,fired_at=null,
 history=history||jsonb_build_array('Approved one task') from budget where j.id=budget.id returning j.*`;
  if (job && !job.general && !job.by_capacity) await dispatch(job);
  return !!job;
}
export async function dispatch(job) {
  if (!process.env.STUDIO_TRIGGER_KEY) return;
  const sql = getSql();
  const [row] = await sql`update studio_jobs j set dispatch='sending',fired_at=now()
 from studio_available h where j.worker=h.id and j.id=${job.id} and j.revision=${job.revision}
 and j.state='ready' and not j.general and not j.by_capacity and j.dispatch is null and j.expires_at>now() and h.enabled and h.connected and h.checked_at is not null
 and not h.paused and h.in_hours and h.trigger_box is not null returning h.trigger_box,h.id`;
  if (!row) return;
  let status = "unknown";
  try {
    status = await fire(row.id, row.trigger_box, job);
  } catch {
    /* A timeout is ambiguous. Never replay automatically. */
  }
  await sql`update studio_jobs set dispatch=${status} where id=${job.id} and revision=${job.revision}`;
  if (status === "limited") await sql`update studio_helpers set enabled=false where id=${row.id}`;
}

export async function runTool(helper, name, args = {}) {
  const sql = getSql();
  const [h] = await sql`select * from studio_available where id=${helper}`;
  if (!h) throw Error("Connection unavailable");
  if (name === "check_connection") {
    await sql`update studio_helpers set checked_at=now() where id=${helper}`;
    return {
      bot: h.bot_name,
      slug: h.bot_slug,
      workspace: h.workspace_name,
      space: h.space_id,
      enabled: h.enabled && !h.paused,
    };
  }
  if (name === "next_offer") {
    await sql`update studio_helpers set checked_at=now() where id=${helper}`;
    if (!h.enabled || h.paused || !h.in_hours) return { offer: null };
    const [offer] = await sql`select id,revision from studio_jobs where worker=${helper} and state='ready'
 and expires_at>now() and space_id=${h.space_id} order by created_at limit 1`;
    return { offer: offer || null };
  }
  const { id, revision, lease } = args;
  if (!id || typeof id !== "string" || !Number.isInteger(revision)) throw Error("Job reference required");
  if (name === "claim") {
    const [job] = await sql`update studio_jobs j set state='working',lease=${randomUUID()},updated_at=now(),
 expires_at=now()+interval '45 minutes',history=history||jsonb_build_array('Draft started')
 from studio_available a where j.id=${id} and j.worker=a.id and a.id=${helper} and j.space_id=a.space_id
 and a.enabled and not a.paused and a.in_hours and j.revision=${revision} and j.state='ready' and j.expires_at>now()
 returning j.id,j.revision,j.lease,j.title,j.brief,j.source_url,j.destination,j.draft,j.note,j.due`;
    if (!job) throw Error("Offer no longer available");
    return job;
  }
  if (typeof lease !== "string" || !lease) throw Error("Lease required");
  const [job] =
    await sql`select * from studio_jobs where id=${id} and worker=${helper} and space_id=${h.space_id} and revision=${revision} and lease=${lease}`;
  if (!job) throw Error("Lease invalid");
  const next = { renew: "working", checkpoint: "working", block: "blocked", submit_for_review: "review" }[
    name
  ];
  if (!next) throw Error("Unknown tool");
  const draft = args.draft ? validDraft(job, args.draft) : job.draft;
  if ((args.draft || ["checkpoint", "submit_for_review"].includes(name)) && !draft)
    throw Error("Provide a new frame in the approved destination file");
  const note = String(args.note || "")
    .trim()
    .slice(0, 1000);
  if (next !== "working" && !note) throw Error("Explain the result or blocker");
  if (job.state === next && next !== "working" && job.note === note && draft === job.draft)
    return { state: next };
  const [saved] =
    await sql`update studio_jobs j set state=${next},updated_at=now(),draft=${draft},note=coalesce(nullif(${note},''),j.note),
 history=case when ${next}='working' then history else history||jsonb_build_array(${next}::text||' · '||${note}::text) end,
 expires_at=now()+interval '45 minutes' from studio_available a
 where j.id=${id} and j.state='working' and j.worker=a.id and a.id=${helper} and j.lease=${lease} and j.revision=${revision}
 and j.expires_at>now() and (${name}='block' or (a.enabled and not a.paused)) returning j.state`;
  if (!saved) throw Error("Stop. Lease expired or paused.");
  return saved;
}
