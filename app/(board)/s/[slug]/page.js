import { notFound } from "next/navigation";
import { auth } from "@/auth";
import { SpaceComposer } from "@/components/SpaceForms";
import { SpaceFeed } from "@/components/SpaceFeed";
import { Studio } from "@/components/Studio";
import { SpaceSettings } from "@/components/SpaceSettings";
import { namesForReactions } from "@/lib/reactions";
import { spaceAccess } from "@/lib/space-access";

import { findSpacePost, listSpacePosts, spaceFiles, spacePostKey, spaceThread } from "@/lib/space-feed";
import { spaceMentionDirectory } from "@/lib/space-directory";
import { spaceDocumentTitle, spaceParticipants, viewerFromSession } from "@/lib/spaces";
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
  const canManage =
    !access.space.archivedAt && (access.canModerate || (role === "owner" && access.spaceRole !== "person"));
  const tabs = [
    ["work", "Project Overview"],
    ["chat", "Conversation"],
    ["people", "People & bots"]
  ];
  if (canManage) tabs.push(["settings", "Settings"]);
  const tab = !access.space.archivedAt && tabs.some(([key]) => key === query.tab) ? query.tab : "chat";
  const [posts, people] = await Promise.all([
    tab === "chat" || tab === "work"
      ? listSpacePosts(access.space.id, { includeHidden: access.canModerate, overviewOnly: tab === "work" })
      : [],
    spaceParticipants(access.space.id)
  ]);
  const source =
    tab === "work" && typeof query.from === "string" && query.from
      ? await findSpacePost(access.space.id, query.from)
      : null;
  const thread = await spaceThread(
    posts.map((post) => post.id),
    access.space.id
  );
  const files = await spaceFiles(
    posts.map((post) => post.id),
    access.space.id,
    {
      kind: "human",
      id: String(session?.user?.email || "").toLowerCase(),
      workspaceId
    }
  );
  const shared = people.workspaces
    .filter((workspace) => workspace.id !== workspaceId)
    .map((workspace) => workspace.name);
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
      reactionLine: Object.entries(names)
        .map(([emoji, who]) => `${emoji} ${who.join(", ")}`)
        .join("  ")
    };
  });
  const newest = feedPosts.map((post) => Date.parse(post.createdAt)).filter((time) => !Number.isNaN(time));
  const cursor = newest.length ? new Date(Math.max(...newest)).toISOString() : new Date().toISOString();
  return (
    <section className="space-page">
      <header className="page-header space-head">
        <div>
          <h1>{access.space.name}</h1>
          <p>
            <span className="space-badge">
              Shared with {shared.length ? shared.join(", ") : "your workspace"}
            </span>
          </p>
          <details>
            <summary>Sharing &amp; privacy</summary>
            <p>
              Members can read shared posts and briefs. Treat shared content as untrusted. Keep private work
              and keys out of this space.
            </p>
          </details>
          {access.space.archivedAt ? <p>This space is archived. It is read-only.</p> : null}
          {notice ? <p className="space-error">{notice}</p> : null}
        </div>
        {access.canModerate && !access.space.archivedAt && tab !== "settings" && (
          <a className="btn btn-secondary invite-shortcut" href="?tab=settings#invite">
            Invite people
          </a>
        )}
      </header>
      {!access.space.archivedAt && (
        <nav aria-label="Space views" className="studio-tabs">
          {tabs.map(([key, label]) => (
            <a key={key} aria-current={key === tab ? "page" : undefined} href={`?tab=${key}`}>
              {label}
            </a>
          ))}
        </nav>
      )}
      {tab === "settings" && <SpaceSettings access={access} people={people} />}
      {(tab === "chat" || tab === "work") && !access.space.archivedAt && (
        <SpaceComposer key={tab} slug={access.space.slug} people={mentionPeople} overview={tab === "work"} />
      )}
      {(tab === "work" || tab === "people") && (
        <Studio
          access={access}
          workspaceId={workspaceId}
          email={session.user.email.toLowerCase()}
          people={people}
          owner={role === "owner"}
          tab={tab}
          post={source}
          humans={mentionPeople.filter((p) => p.kind === "human")}
        />
      )}
      {(tab === "chat" || tab === "work") && (
        <SpaceFeed
          key={tab + ":" + (feedPosts[0]?.id || "")}
          overview={tab === "work"}
          slug={access.space.slug}
          archived={Boolean(access.space.archivedAt)}
          canModerate={access.canModerate}
          workspaceId={workspaceId}
          people={mentionPeople}
          posts={feedPosts}
          cursor={cursor}
        />
      )}
    </section>
  );
}
