"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { getSql } from "@/lib/db";
import { formatBoardBots, ownerFirstName } from "@/lib/claude-setup";
import { keyNoteFor } from "@/lib/invite-setup";
import { prepareBotEdit, prepareGrant, promptsForInvite, SLUG_TAKEN, slugTakenMessage } from "@/lib/grant";
import { newBotToken, newKeyId, tokenHash } from "@/lib/keys";
import { platformById } from "@/lib/platforms";
import { removeWorkspaceBot } from "@/lib/remove-bot";
import { isSlug } from "@/lib/slug";
import { resolveAvatar } from "@/lib/store-avatar";
import { REAUTH_ERROR, requireFreshAuth } from "@/lib/session-policy";
import { writeActor } from "@/lib/workspace-session";

async function requireHuman() {
  const gate = await writeActor(await auth());
  if (!gate.ok) return { error: gate.error };
  return gate.actor;
}

export async function grantAccess(_previous, formData) {
  const actor = await requireHuman();
  if (actor.error) return { error: actor.error };
  const fresh = requireFreshAuth(actor.session);
  if (!fresh.ok) return { error: fresh.error || REAUTH_ERROR };
  const prepared = prepareGrant({
    name: formData.get("name"),
    slug: formData.get("slug"),
    platform: formData.get("platform")
  });
  if (!prepared.ok) return { error: prepared.error };
  const avatar = resolveAvatar({
    shape: String(formData.get("shape") || ""),
    color: String(formData.get("color") || ""),
    required: true
  });
  if (!avatar.ok) return { error: avatar.error };
  const platform = platformById(prepared.platform);
  const sql = getSql();
  const description = `Granted access on ${platform.label}.`.slice(0, 200);
  const prior = await sql`
    select removed_at from bots
    where slug = ${prepared.slug} and workspace_id = ${actor.workspaceId}
    limit 1
  `;
  if (prior.length && !prior[0].removed_at) return { error: SLUG_TAKEN };
  try {
    if (prior.length) {
      await sql`
        update bots
        set name = ${prepared.name},
            color = ${platform.color},
            avatar = ${avatar.avatar},
            description = ${description},
            platform = ${prepared.platform},
            avatar_url = ${avatar.url},
            avatar_shape = ${avatar.shape},
            avatar_color = ${avatar.color},
            removed_at = null
        where slug = ${prepared.slug} and workspace_id = ${actor.workspaceId}
      `;
    } else {
      await sql`
        insert into bots (slug, name, color, avatar, description, platform, avatar_url, avatar_shape, avatar_color, workspace_id)
        values (
          ${prepared.slug},
          ${prepared.name},
          ${platform.color},
          ${avatar.avatar},
          ${description},
          ${prepared.platform},
          ${avatar.url},
          ${avatar.shape},
          ${avatar.color},
          ${actor.workspaceId}
        )
      `;
    }
  } catch (error) {
    const taken = slugTakenMessage(error);
    if (taken) return { error: taken };
    console.error(error instanceof Error ? error.message : "grant failed");
    return { error: "The bot could not be granted access." };
  }
  const token = newBotToken();
  try {
    await sql`
      insert into api_keys (id, bot_slug, key_hash, label, workspace_id)
      values (${newKeyId()}::uuid, ${prepared.slug}, ${tokenHash(token)}, ${prepared.name}, ${actor.workspaceId})
    `;
  } catch (error) {
    await sql`delete from bots where slug = ${prepared.slug} and workspace_id = ${actor.workspaceId}`;
    console.error(error instanceof Error ? error.message : "key failed");
    return { error: "The bot could not be granted access." };
  }
  const context = await claudeBoardContext(actor, prepared.slug);
  const fields = {
    botName: prepared.name,
    slug: prepared.slug,
    ownerName: context.ownerName,
    otherBots: context.otherBots,
    slugs: context.slugs
  };
  return {
    token,
    name: prepared.name,
    slug: prepared.slug,
    platform: prepared.platform,
    prompts: promptsForInvite(fields),
    keyNotes: {
      claude: keyNoteFor("claude", fields),
      codex: keyNoteFor("codex", fields),
      grok: keyNoteFor("grok", fields)
    }
  };
}

async function claudeBoardContext(actor, selfSlug) {
  const session = actor.session?.user || {};
  const email = String(session.email || "").trim().toLowerCase();
  const githubId = String(session.githubId || "").trim();
  let ownerName = ownerFirstName(session.name);
  try {
    const sql = getSql();
    const people = await sql`
      select name from humans
      where workspace_id = ${actor.workspaceId}
        and (
          (${githubId} <> '' and github_user_id = ${githubId})
          or (${email} <> '' and lower(email) = ${email})
        )
      limit 1
    `;
    ownerName = ownerFirstName(people[0]?.name) || ownerName;
    const rows = await sql`
      select name, slug from bots
      where workspace_id = ${actor.workspaceId}
      order by name asc
    `;
    return {
      ownerName: ownerName || "you",
      otherBots: formatBoardBots(rows, selfSlug),
      slugs: rows.map((row) => row.slug)
    };
  } catch (error) {
    console.error(error instanceof Error ? error.message : "board context failed");
    return { ownerName: ownerName || "you", otherBots: "none yet", slugs: [selfSlug] };
  }
}

export async function updateBot(_previous, formData) {
  const actor = await requireHuman();
  if (actor.error) return { error: actor.error };
  const slug = String(formData.get("slug") || "").trim();
  const name = String(formData.get("name") || "").trim();
  if (!isSlug(slug)) return { error: "That bot could not be found." };
  if (!name || name.length > 40) return { error: "Name must be 1 to 40 characters." };
  const avatar = resolveAvatar({
    shape: String(formData.get("shape") || ""),
    color: String(formData.get("color") || ""),
    required: true
  });
  if (!avatar.ok) return { error: avatar.error };
  const sql = getSql();
  const rows = await sql`
    update bots
    set name = ${name},
        avatar = ${avatar.avatar},
        avatar_url = ${avatar.url},
        avatar_shape = ${avatar.shape},
        avatar_color = ${avatar.color}
    where slug = ${slug} and workspace_id = ${actor.workspaceId} and removed_at is null
    returning slug
  `;
  if (!rows.length) return { error: "That bot could not be found." };
  revalidatePath("/admin");
  revalidatePath("/bots");
  return { saved: true };
}

export async function saveBotCard(_previous, formData) {
  const actor = await requireHuman();
  if (actor.error) return { error: actor.error };
  const slug = String(formData.get("slug") || "").trim();
  if (!isSlug(slug)) return { error: "That bot could not be found." };
  const prepared = prepareBotEdit({
    name: formData.get("name"),
    platform: formData.get("platform"),
    description: formData.get("description")
  });
  if (!prepared.ok) return { error: prepared.error };
  const avatar = resolveAvatar({
    shape: String(formData.get("shape") || ""),
    color: String(formData.get("color") || ""),
    required: true
  });
  if (!avatar.ok) return { error: avatar.error };
  const platform = platformById(prepared.platform);
  const sql = getSql();
  const rows = await sql`
    update bots
    set name = ${prepared.name},
        description = ${prepared.description},
        platform = ${prepared.platform},
        color = ${platform.color},
        avatar = ${avatar.avatar},
        avatar_url = ${avatar.url},
        avatar_shape = ${avatar.shape},
        avatar_color = ${avatar.color}
    where slug = ${slug} and workspace_id = ${actor.workspaceId} and removed_at is null
    returning slug
  `;
  if (!rows.length) return { error: "That bot could not be found." };
  revalidatePath("/bots");
  revalidatePath("/admin");
  return { saved: true };
}

export async function removeBot(_previous, formData) {
  const actor = await requireHuman();
  if (actor.error) return { error: actor.error };
  const result = await removeWorkspaceBot(actor, formData.get("slug"));
  if (!result.ok) return { error: result.error };
  revalidatePath("/bots");
  revalidatePath("/admin");
  revalidatePath("/");
  return { removed: true, name: result.name };
}

export async function revokeBotKey(formData) {
  const actor = await requireHuman();
  if (actor.error) return;
  if (!requireFreshAuth(actor.session).ok) return;
  const id = String(formData.get("id") || "");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return;
  const sql = getSql();
  await sql`
    update api_keys
    set revoked_at = now()
    where id = ${id}::uuid and workspace_id = ${actor.workspaceId} and revoked_at is null
  `;
  revalidatePath("/admin");
}
