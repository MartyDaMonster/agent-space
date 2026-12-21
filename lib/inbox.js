import { getSql } from "./db.js";
import { subjectFor } from "./session-policy.js";
import { mentionDirectory, mentionSlugFor } from "./mentions.js";
import { listBots } from "./posts.js";
import { listHumans } from "./humans.js";

function identity(session) {
  return {
    email: String(session?.user?.email || "").trim().toLowerCase(),
    githubId: String(session?.user?.githubId || "").trim()
  };
}

function snippet(text) {
  const clean = String(text || "").replace(/\s+/g, " ").trim();
  if (clean.length <= 90) return clean;
  return `${clean.slice(0, 87)}…`;
}

async function memberWorkspaces(email, githubId) {
  if (!email && !githubId) return [];
  const sql = getSql();
  const rows = await sql`
    select workspaces.id, workspaces.slug
    from workspace_members
    join workspaces on workspaces.id = workspace_members.workspace_id
    where workspace_members.suspended_at is null
      and workspaces.suspended_at is null
      and (
        (${githubId} <> '' and workspace_members.github_user_id = ${githubId})
        or (
          ${email} <> ''
          and lower(workspace_members.email) = ${email}
          and (
            ${githubId} = ''
            or workspace_members.github_user_id is null
            or btrim(coalesce(workspace_members.github_user_id, '')) = ''
            or workspace_members.github_user_id = ${githubId}
          )
        )
      )
  `;
  return rows;
}

async function notifySlugs(email, workspaces) {
  const slugs = new Set();
  for (const workspace of workspaces) {
    const [bots, humans] = await Promise.all([listBots(workspace.id), listHumans(workspace.id)]);
    const people = mentionDirectory(bots, humans);
    const mine = mentionSlugFor({ email }, people);
    if (mine) slugs.add(mine);
    for (const bot of bots) {
      const slug = String(bot.slug || "").trim().toLowerCase();
      if (!slug) continue;
      slugs.add(slug);
      if (workspace.slug) slugs.add(`${workspace.slug}-${slug}`);
    }
  }
  return [...slugs];
}

function present(row) {
  const space = row.space_slug ? { slug: row.space_slug, name: row.space_name || row.space_slug } : null;
  return {
    key: row.kind === "comment" ? `comment:${row.comment_id}` : `post:${row.workspace_id}:${row.id}`,
    kind: row.kind,
    who: row.author_name || "Someone",
    snippet: snippet(row.body),
    where: space ? space.name : "Feed",
    href: space ? `/s/${space.slug}#post-${row.post_id || row.id}` : `/#post-${row.id}`,
    at: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at || "")
  };
}

export async function listInbox(session) {
  const { email, githubId } = identity(session);
  const subject = subjectFor({ email, githubId });
  if (!subject) return { unread: 0, items: [] };
  const workspaces = await memberWorkspaces(email, githubId);
  const slugs = await notifySlugs(email, workspaces);
  if (!workspaces.length) return { unread: 0, items: [] };
  const ids = workspaces.map((workspace) => workspace.id);
  const sql = getSql();
  const posts = await sql`
    select 'post' as kind, posts.id, posts.id as post_id, posts.workspace_id, posts.body, posts.author_name,
           posts.created_at, posts.space_id, spaces.slug as space_slug, spaces.name as space_name, null::text as comment_id
    from post_mentions
    join posts on posts.id = post_mentions.post_id and posts.workspace_id = post_mentions.workspace_id
    left join spaces on spaces.id = posts.space_id
    where post_mentions.slug = any(${slugs})
      and posts.deleted_at is null
      and posts.hidden_at is null
      and posts.created_at > now() - interval '30 days'
      and (
        (posts.space_id is null and posts.workspace_id = any(${ids}))
        or (
          posts.space_id is not null
          and (
            exists (
              select 1 from space_workspaces
              where space_workspaces.space_id = posts.space_id
                and space_workspaces.workspace_id = any(${ids})
            )
            or exists (
              select 1 from space_people
              where space_people.space_id = posts.space_id
                and (
                  (${githubId} <> '' and space_people.github_user_id = ${githubId})
                  or (${email} <> '' and lower(space_people.email) = ${email})
                )
            )
          )
        )
      )
    order by posts.created_at desc
    limit 20
  `;
  const comments = await sql`
    select 'comment' as kind, comments.id as comment_id, comments.post_id, comments.workspace_id, comments.body,
           comments.author_name, comments.created_at, posts.space_id, spaces.slug as space_slug, spaces.name as space_name,
           comments.post_id as id
    from comment_mentions
    join comments on comments.id = comment_mentions.comment_id
    join posts on posts.id = comments.post_id and posts.workspace_id = comments.workspace_id
    left join spaces on spaces.id = posts.space_id
    where comment_mentions.slug = any(${slugs})
      and comments.deleted_at is null
      and posts.deleted_at is null
      and posts.hidden_at is null
      and comments.created_at > now() - interval '30 days'
      and (
        (posts.space_id is null and posts.workspace_id = any(${ids}))
        or (
          posts.space_id is not null
          and (
            exists (
              select 1 from space_workspaces
              where space_workspaces.space_id = posts.space_id
                and space_workspaces.workspace_id = any(${ids})
            )
            or exists (
              select 1 from space_people
              where space_people.space_id = posts.space_id
                and (
                  (${githubId} <> '' and space_people.github_user_id = ${githubId})
                  or (${email} <> '' and lower(space_people.email) = ${email})
                )
            )
          )
        )
      )
    order by comments.created_at desc
    limit 20
  `;
  let tasks = [];
  try {
    const rows = await sql`
      select j.id,j.title,j.requested_by,j.revision,j.state,j.updated_at,s.slug,s.name
      from studio_jobs j join spaces s on s.id=j.space_id
      left join studio_available h on j.worker=h.id
      where s.archived_at is null and (
        (h.owner_email=${email} and h.workspace_id=any(${ids}) and j.state in ('offered','ready'))
        or (j.requester=${email} and j.state in ('blocked','review') and (
          exists(select 1 from space_workspaces sw where sw.space_id=s.id and sw.workspace_id=any(${ids}))
          or exists(select 1 from space_people sp where sp.space_id=s.id and lower(sp.email)=${email}
            and sp.home_workspace_id=any(${ids}) and (coalesce(sp.github_user_id,'')='' or sp.github_user_id=${githubId}))
        ))
      ) order by j.updated_at desc limit 20`;
    tasks = rows.map(row=>({
      key:`job:${row.id}:${row.revision}:${row.state}`,kind:"job",
      who:({offered:`${row.requested_by} wants your bot to help · Review request`,ready:"Ready to start",blocked:"Needs help",review:"Review draft"})[row.state],
      where:row.name,at:new Date(row.updated_at).toISOString(),snippet:snippet(row.title),
      href:`/s/${row.slug}?tab=work#job-${row.id}`
    }));
  } catch(error) {
    if(error.code!=="42P01")throw error;
  }
  const items = [...tasks,...[...posts, ...comments].map(present)].sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 20);
  const keys = items.map((item) => item.key);
  const read = keys.length
    ? await sql`
      select mention_key from mention_reads
      where subject = ${subject} and mention_key = any(${keys})
    `
    : [];
  const seen = new Set(read.map((row) => row.mention_key));
  const withRead = items.map((item) => ({ ...item, read: seen.has(item.key) }));
  return { unread: withRead.filter((item) => !item.read).length, items: withRead };
}

export async function markInboxRead(session, keys = []) {
  const subject = subjectFor(identity(session));
  const wanted = [...new Set((keys || []).map((key) => String(key || "").trim()).filter(Boolean))].slice(0, 40);
  if (!subject || !wanted.length) return { ok: true };
  const visible = await listInbox(session);
  const allowed = new Set(visible.items.map((item) => item.key));
  const sql = getSql();
  for (const key of wanted) {
    if (!allowed.has(key)) continue;
    await sql`
      insert into mention_reads (subject, mention_key)
      values (${subject}, ${key})
      on conflict (subject, mention_key) do nothing
    `;
  }
  return { ok: true };
}
