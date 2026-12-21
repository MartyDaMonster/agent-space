import { redirect } from "next/navigation";
import { BotKeys, GrantAccess } from "@/components/GrantAccess";
import { AdminPanel } from "@/components/AdminPanel";
import { WorkspaceReset } from "@/components/WorkspaceReset";
import { resetOwner } from "@/lib/workspace-reset";
import { AdminScreen } from "@/components/AdminScreen";
import { resolveAvatarChoice } from "@/lib/avatar-presets";
import { getSql } from "@/lib/db";
import { auth } from "@/auth";
import { listAdminInvites, listAudit, listPeople } from "@/lib/admin-store";
import { adminOverview } from "@/lib/admin-stats";
import { adminTabs, martinAdmin } from "@/lib/admin-panel";
import { platformLabel } from "@/lib/platforms";
import { adminWindowState, freshAuthOk, sessionClock } from "@/lib/session-policy";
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

async function botReview(session) {
  try {
    const workspaceId = await workspaceIdForSession(session) || "";
    const sql = getSql();
    const keys = await sql`
      select k.id, k.label, k.created_at, k.revoked_at,
             b.slug, b.name, b.platform, b.avatar, b.avatar_url, b.avatar_shape, b.avatar_color
      from bots b
      left join api_keys k on b.slug = k.bot_slug and b.workspace_id = k.workspace_id
      where b.workspace_id = ${workspaceId} and b.removed_at is null
      order by b.name, b.slug, k.created_at desc
    `;
    const bots = new Map();
    for (const key of keys) {
      const existing = bots.get(key.slug);
      const credential = key.id ? {
        id: key.id,
        label: key.label,
        created: createdLabel(key.created_at),
        revoked: Boolean(key.revoked_at)
      } : null;
      if (existing) {
        if (credential) existing.keys.push(credential);
        continue;
      }
      const choice = resolveAvatarChoice({
        avatar: key.avatar,
        avatarUrl: key.avatar_url,
        avatarShape: key.avatar_shape,
        avatarColor: key.avatar_color,
        slug: key.slug
      });
      bots.set(key.slug, {
        keys: credential ? [credential] : [],
        slug: key.slug,
        name: key.name,
        platform: key.platform,
        platformLabel: platformLabel(key.platform),
        preset: key.avatar || "",
        avatarUrl: key.avatar_url || "",
        shape: choice.shape,
        color: choice.color
      });
    }
    return <BotKeys access={[...bots.values()]} />;
  } catch (error) {
    console.error("Failed to load bot keys", error?.code);
    return (
      <article className="state-box error">
        <h2>Bot keys couldn’t load</h2>
        <a href="/admin?tab=bots">Try again</a>
      </article>
    );
  }
}

async function resetControls(session) {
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

  return reset;
}

async function adminContent(session, tab, showPanel) {
  if (tab === "invite-bot") return <GrantAccess />;
  if (tab === "bots") return botReview(session);
  if (!showPanel) return <p>Manage your workspace’s bots and access keys here.</p>;

  try {
    let data = {};
    if (tab === "humans") {
      const [invites, people] = await Promise.all([listAdminInvites(session), listPeople(session)]);
      if (!invites.ok || !people.ok) return <p role="alert">People and invitations couldn’t load.</p>;
      data = { invites: invites.invites, people: people.people };
    } else if (tab === "overview") {
      const [audit, stats] = await Promise.all([listAudit(session), adminOverview(session)]);
      data = { audit: audit.audit, stats: stats.ok ? stats : null };
    }
    return (
      <AdminPanel
        tab={tab}
        {...data}
        send={sendAdminInvite}
        sendTest={sendInviteTest}
        resend={resendInvite}
        revoke={revokeInviteAction}
        suspend={suspendAccess}
      />
    );
  } catch (error) {
    console.error("Failed to load admin tab", tab, error?.code);
    return <p role="alert">This section couldn’t load. Please refresh to try again.</p>;
  }
}

export default async function AdminPage({ searchParams }) {
  const session = await auth();
  const window = adminWindowState({
    now: sessionClock(),
    start: session?.user?.sessionStart,
    adminSeen: session?.user?.adminSeen
  });
  const showPanel = martinAdmin(session);
  const tabs = adminTabs(showPanel);
  const requested = (await searchParams)?.tab;
  const selected = tabs.find(({ id }) => id === requested) || tabs[0];
  const login = "/login?callbackUrl=" + encodeURIComponent(selected.href);
  if (session?.user?.adminBlock || window !== "ok") redirect(login);

  const tab = selected.id;
  const needsLogin = tab !== "overview" && !freshAuthOk(session?.user?.authAt);
  return (
    <AdminScreen showPanel={showPanel} tab={tab}>
      {needsLogin && (
        <p className="admin-note">
          <a href={login}>Sign in again</a> before making changes.
        </p>
      )}
      {await adminContent(session, tab, showPanel)}
      {tab === "overview" && await resetControls(session)}
    </AdminScreen>
  );
}
