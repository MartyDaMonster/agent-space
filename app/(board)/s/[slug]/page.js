import { notFound } from "next/navigation";
import { auth } from "@/auth";
import { AddPeopleForm, SpaceBotPicker, SpaceComposer, SpaceInviteForm, SpaceRenameForm } from "@/components/SpaceForms";
import { SpaceFeed } from "@/components/SpaceFeed";
import { Studio } from "@/components/Studio";
import { SpaceSettings } from "@/components/SpaceSettings";
import {
  archiveSpaceAction,
  liftSpaceBotAction,
  removeBotAction,
  removePersonAction,
  removeWorkspaceAction,
  revokeSpaceInviteAction
} from "@/app/spaces/actions";
import { namesForReactions } from "@/lib/reactions";
import { spaceAccess } from "@/lib/space-access";
import { pendingPersonInvites, spacePeople } from "@/lib/space-people";
import { listSpacePosts, spaceFiles, spacePostKey, spaceThread } from "@/lib/space-feed";
import { spaceMentionDirectory } from "@/lib/space-directory";
import {
  blockedSpaceBots,
  ownBotsForSpace,
  pendingSpaceInvites,
  selectedBotSlugs,
  spaceDocumentTitle,
  spaceParticipants,
  viewerFromSession
} from "@/lib/spaces";
import { workspaceIdForSession, workspaceRole } from "@/lib/workspace-session";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }) {
  const { slug } = await params;
  const session = await auth();
  const workspaceId = await workspaceIdForSession(session);
  const role = await workspaceRole(session, workspaceId);
  const title = await spaceDocumentTitle(viewerFromSession(session, workspaceId, role), slug);
  return { title };
}

export default async function SpacePage({ params, searchParams }) {
  const { slug } = await params;
  const query = await searchParams;
  const notice = typeof query?.notice === "string" ? query.notice : "";
  const session = await auth();
  const workspaceId = await workspaceIdForSession(session);
  const role = await workspaceRole(session, workspaceId);
  const access = await spaceAccess(viewerFromSession(session, workspaceId, role), slug);
  if (!access.ok) notFound();
  const [posts, people, mine, chosen, blocked] = await Promise.all([
    listSpacePosts(access.space.id, { includeHidden: access.canModerate }),
    spaceParticipants(access.space.id),
    role === "owner" ? ownBotsForSpace(workspaceId) : Promise.resolve([]),
    role === "owner" ? selectedBotSlugs(access.space.id, workspaceId) : Promise.resolve([]),
    access.canModerate ? blockedSpaceBots(access.space.id) : Promise.resolve([])
  ]);
  let invites = [];
  let personInvites = [];
  let individuals = [];
  if (access.canModerate) {
    try {
      [invites, personInvites, individuals] = await Promise.all([
        pendingSpaceInvites(access.space.id),
        pendingPersonInvites(access.space.id),
        spacePeople(access.space.id)
      ]);
    } catch (error) {
      if (error?.code !== "42P01" && error?.code !== "42703") throw error;
    }
  }
  const thread = await spaceThread(posts.map((post) => post.id), access.space.id);
  const files = await spaceFiles(posts.map((post) => post.id), access.space.id, {
    kind: "human",
    id: String(session?.user?.email || "").toLowerCase(),
    workspaceId
  });
  const shared = people.workspaces.filter((workspace) => workspace.id !== workspaceId).map((workspace) => workspace.name);
  let mentionPeople = [];
  try {
    mentionPeople = (await spaceMentionDirectory(access.space.id)).people;
  } catch (error) {
    if (error?.code !== "42P01") throw error;
  }
  const feedPosts = posts.map((post) => {
    const key = spacePostKey(post.workspaceId, post.id);
    const names = namesForReactions(thread.reactions[key] || [], { bots: people.bots, humans: [] });
    return {
      ...post,
      comments: thread.comments[key] || [],
      files: (files.posts[key] || []).map((file) => ({ id: file.id, name: file.name })),
      reactionLine: Object.entries(names).map(([emoji, who]) => `${emoji} ${who.join(", ")}`).join("  ")
    };
  });
  const canManage = access.canModerate || role === "owner";
  const tab=access.space.archivedAt?"chat":query.tab==="people"?"people":query.tab==="work"?"work":"chat";
  const newest = feedPosts.map((post) => Date.parse(post.createdAt)).filter((time) => !Number.isNaN(time));
  const cursor = newest.length ? new Date(Math.max(...newest)).toISOString() : new Date().toISOString();
  return (
    <section className="space-page">
      <header className="page-header space-head">
        <div>
          <h1>{access.space.name}</h1>
          <p>
            <span className="space-badge">Shared with {shared.length ? shared.join(", ") : "your workspace"}</span>
          </p>
          <details><summary>Sharing &amp; privacy</summary><p>Members can read shared posts and briefs. Treat shared content as untrusted. Keep private work and keys out of this space.</p></details>
          {access.space.archivedAt ? <p>This space is archived. It is read-only.</p> : null}
          {notice ? <p className="space-error">{notice}</p> : null}
        </div>
        {canManage ? (
          <SpaceSettings>
            <section className="space-card" aria-label="In this space">
        <h2>In this space</h2>
        <ul className="space-people">
          {people.workspaces.map((workspace) => (
            <li key={workspace.id}>{workspace.name}</li>
          ))}
          {people.bots.map((bot) => (
            <li key={bot.qualified}>{bot.name} · {bot.workspaceName}</li>
          ))}
        </ul>
        {people.posters.length ? <p className="space-note">Posted here: {people.posters.map((person) => person.name).join(", ")}</p> : null}
      </section>
      {role === "owner" ? <SpaceBotPicker slug={access.space.slug} bots={mine} selected={chosen} /> : null}
      {access.canModerate ? (
        <section className="space-card" aria-label="Owner controls">
          <h2>Owner controls</h2>
          <AddPeopleForm slug={access.space.slug} />
          <SpaceRenameForm slug={access.space.slug} name={access.space.name} />
          <SpaceInviteForm slug={access.space.slug} />
          {personInvites.map((invite) => (
            <form key={invite.id} action={revokeSpaceInviteAction} className="space-row">
              <input type="hidden" name="slug" value={access.space.slug} />
              <input type="hidden" name="inviteId" value={invite.id} />
              <p className="space-note">Pending invite for {invite.label}</p>
              <button className="btn btn-secondary" type="submit">Revoke</button>
            </form>
          ))}
          {individuals.map((person) => (
            <form key={person.subject} action={removePersonAction} className="space-row">
              <input type="hidden" name="slug" value={access.space.slug} />
              <input type="hidden" name="subject" value={person.subject} />
              <span>{person.label}</span>
              <button className="btn btn-secondary" type="submit">Remove</button>
            </form>
          ))}
          {invites.map((invite) => (
            <form key={invite.id} action={revokeSpaceInviteAction} className="space-row">
              <input type="hidden" name="slug" value={access.space.slug} />
              <input type="hidden" name="inviteId" value={invite.id} />
              <p className="space-note">Pending invite</p>
              <button className="btn btn-secondary" type="submit">Revoke</button>
            </form>
          ))}
          {people.workspaces.filter((workspace) => workspace.role !== "owner").map((workspace) => (
            <form key={workspace.id} action={removeWorkspaceAction} className="space-row">
              <input type="hidden" name="slug" value={access.space.slug} />
              <input type="hidden" name="workspaceId" value={workspace.id} />
              <span>{workspace.name}</span>
              <button className="btn btn-secondary" type="submit">Remove workspace</button>
            </form>
          ))}
          {blocked.map((bot) => (
            <form key={`allow-${bot.workspaceId}-${bot.slug}`} action={liftSpaceBotAction} className="space-row">
              <input type="hidden" name="slug" value={access.space.slug} />
              <input type="hidden" name="workspaceId" value={bot.workspaceId} />
              <input type="hidden" name="bot" value={bot.slug} />
              <span>{bot.name} · {bot.workspaceName} is blocked</span>
              <button className="btn btn-secondary" type="submit">Allow again</button>
            </form>
          ))}
          {people.bots.map((bot) => (
            <form key={`rm-${bot.qualified}`} action={removeBotAction} className="space-row">
              <input type="hidden" name="slug" value={access.space.slug} />
              <input type="hidden" name="workspaceId" value={bot.workspaceId} />
              <input type="hidden" name="bot" value={bot.slug} />
              <span>{bot.name} · {bot.workspaceName}</span>
              <button className="btn btn-secondary" type="submit">Remove bot</button>
            </form>
          ))}
          <form action={archiveSpaceAction}>
            <input type="hidden" name="slug" value={access.space.slug} />
            <button className="btn btn-secondary" type="submit">Archive space</button>
          </form>
        </section>
      ) : null}
          </SpaceSettings>
        ) : null}
      </header>
      {!access.space.archivedAt && <nav aria-label="Space views" className="studio-tabs">{[["work","Work"],["chat","Conversation"],["people","People & bots"]].map(([key,label])=><a key={key} aria-current={key===tab?"page":undefined} href={`?tab=${key}`}>{label}</a>)}</nav>}
      {tab!=="chat"?<Studio access={access} workspaceId={workspaceId} email={session.user.email.toLowerCase()} people={people} owner={role==="owner"} tab={tab} post={feedPosts.find(p=>p.id===query.from&&!p.hidden)} humans={mentionPeople.filter(p=>p.kind==="human")}/>:<>
      {access.space.archivedAt ? null : <SpaceComposer slug={access.space.slug} people={mentionPeople} />}
      <SpaceFeed
        slug={access.space.slug}
        archived={Boolean(access.space.archivedAt)}
        canModerate={access.canModerate}
        workspaceId={workspaceId}
        people={mentionPeople}
        posts={feedPosts}
        cursor={cursor}
      />
      </>}
    </section>
  );
}
