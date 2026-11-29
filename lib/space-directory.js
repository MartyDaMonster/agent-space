import { getSql } from "./db.js";
import { mentionPeopleFrom } from "./space-mention-people.js";

function safeName(value) {
  const text = String(value || "").trim().replace(/\s+/g, " ");
  if (!text || text.includes("@") || text.length > 80) return "";
  return text;
}

export async function spaceMentionDirectory(spaceId) {
  const sql = getSql();
  const bots = await sql`
    select bots.slug, bots.name, bots.platform, bots.avatar, bots.avatar_url, bots.avatar_shape, bots.avatar_color,
           workspaces.slug as workspace_slug
    from space_bots
    join space_workspaces
      on space_workspaces.space_id = space_bots.space_id
     and space_workspaces.workspace_id = space_bots.workspace_id
    join bots on bots.workspace_id = space_bots.workspace_id and bots.slug = space_bots.bot_slug
    join workspaces on workspaces.id = space_bots.workspace_id
    where space_bots.space_id = ${spaceId}
      and space_bots.blocked_at is null
      and bots.removed_at is null
      and workspaces.suspended_at is null
    order by workspaces.slug asc, bots.slug asc
  `;
  const humans = await sql`
    select members.email, members.github_login,
           (select humans.name from humans
             where lower(humans.email) = lower(members.email)
               and position('@' in humans.name) = 0
             limit 1) as human_name,
           (select humans.image from humans
             where lower(humans.email) = lower(members.email)
             limit 1) as image
    from space_workspaces
    join workspace_members members on members.workspace_id = space_workspaces.workspace_id
    join workspaces on workspaces.id = space_workspaces.workspace_id
    where space_workspaces.space_id = ${spaceId}
      and members.suspended_at is null
      and workspaces.suspended_at is null
    union
    select space_people.email, space_people.github_login, space_people.display_name, ''
    from space_people
    where space_people.space_id = ${spaceId}
  `;
  const labels = humans.map((row) => ({
    email: row.email,
    name: safeName(row.human_name) || safeName(row.display_name) || safeName(row.github_login),
    image: row.image
  })).filter((row) => row.name);
  return mentionPeopleFrom(bots.map((bot) => ({
    slug: bot.slug,
    name: bot.name,
    platform: bot.platform,
    avatar: bot.avatar,
    avatar_url: bot.avatar_url,
    avatar_shape: bot.avatar_shape,
    avatar_color: bot.avatar_color,
    workspaceSlug: bot.workspace_slug
  })), labels);
}
