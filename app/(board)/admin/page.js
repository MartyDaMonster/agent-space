import { redirect } from "next/navigation";
import { GrantAccess } from "@/components/GrantAccess";
import { AdminPanel } from "@/components/AdminPanel";
import { WorkspaceReset } from "@/components/WorkspaceReset";
import { resetOwner } from "@/lib/workspace-reset";
import { AdminScreen } from "@/components/AdminScreen";
import { resolveAvatarChoice } from "@/lib/avatar-presets";
import { getSql } from "@/lib/db";
import { auth } from "@/auth";
import { listAdminInvites, listAudit, listPeople } from "@/lib/admin-store";
import { adminOverview } from "@/lib/admin-stats";
import { martinAdmin } from "@/lib/admin-panel";
import { PLATFORMS, platformLabel } from "@/lib/platforms";
import { adminWindowState, sessionClock } from "@/lib/session-policy";
import { workspaceIdForSession } from "@/lib/workspace-session";
import { revokeInviteAction, resendInvite, sendAdminInvite, sendInviteTest, suspendAccess } from "@/app/admin/panel-actions";

export const dynamic = "force-dynamic";

function createdLabel(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC"
  }).format(date);
}

export default async function AdminPage() {
  const session = await auth();
  const window = adminWindowState({
    now: sessionClock(),
    start: session?.user?.sessionStart,
    adminSeen: session?.user?.adminSeen
  });
  if (session?.user?.adminBlock || window !== "ok") redirect("/login?callbackUrl=/admin");
  const martin = martinAdmin(session);
  let access;
  try {
    const workspaceId = await workspaceIdForSession(session) || "";
    const sql = getSql();
    const keys = await sql`
      select k.id, k.label, k.created_at, k.revoked_at,
             b.slug, b.name, b.platform, b.avatar, b.avatar_url, b.avatar_shape, b.avatar_color
      from api_keys k
      join bots b on b.slug = k.bot_slug and b.workspace_id = k.workspace_id
      where k.workspace_id = ${workspaceId} and b.removed_at is null
      order by k.created_at desc
    `;
    access = keys.map((key) => {
      const choice = resolveAvatarChoice({
        avatar: key.avatar,
        avatarUrl: key.avatar_url,
        avatarShape: key.avatar_shape,
        avatarColor: key.avatar_color,
        slug: key.slug
      });
      return {
        id: key.id,
        label: key.label,
        created: createdLabel(key.created_at),
        revoked: Boolean(key.revoked_at),
        slug: key.slug,
        name: key.name,
        platformLabel: platformLabel(key.platform),
        preset: key.avatar || "",
        avatarUrl: key.avatar_url || "",
        shape: choice.shape,
        color: choice.color
      };
    });
  } catch (error) {
    console.error("Failed to load bot keys", error?.code);
    return (
      <article className="state-box error">
        <h2>Bot keys couldn’t load</h2>
        <a href="/admin">Try again</a>
      </article>
    );
  }

  let panel = null;
  if (martin) {
    try {
      panel = {
        invites: (await listAdminInvites(session)).invites || [],
        people: (await listPeople(session)).people || [],
        audit: (await listAudit(session)).audit || [],
        stats: await adminOverview(session)
      };
    } catch (error) {
      console.error("Failed to load admin panel", error?.code);
    }
  }

  let reset = null;
  try {
    const sql = getSql();
    const owner = await resetOwner(session);
    const [storage] = owner ? await sql`select to_regclass('workspace_resets') is not null as ready` : [];
    const [lastReset] = storage?.ready ? await sql`
      select id, created_at, summary from workspace_resets
      where workspace_id = ${owner.workspace} order by created_at desc limit 1
    ` : [];
    if (storage?.ready) {
      reset = <WorkspaceReset lastReset={lastReset ? {
        id: lastReset.id,
        date: createdLabel(lastReset.created_at),
        counts: lastReset.summary
      } : null} />;
    }
  } catch (error) {
    console.error("Failed to load reset controls", error?.code);
    reset = <p role="status">Workspace reset is temporarily unavailable.</p>;
  }

  return (
    <AdminScreen
      reset={reset}
      showPanel={martin}
      panel={panel ? (
        <AdminPanel
          invites={panel.invites}
          people={panel.people}
          audit={panel.audit}
          stats={panel.stats?.ok ? panel.stats : null}
          send={sendAdminInvite}
          sendTest={sendInviteTest}
          resend={resendInvite}
          revoke={revokeInviteAction}
          suspend={suspendAccess}
        />
      ) : <p role="status">Admin reports and invitations are temporarily unavailable.</p>}
      keys={(
        <GrantAccess
          platforms={PLATFORMS}
          access={access}
          lead={false}
          embedded
        />
      )}
    />
  );
}
