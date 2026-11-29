import { auth } from "@/auth";
import { threadFor } from "@/lib/posts";
import { listActivity } from "@/lib/posts";
import { spaceAccess } from "@/lib/space-access";
import { listSpacePosts, spaceThread, spacePostKey } from "@/lib/space-feed";
import { boardAccess, workspaceIdForSession, workspaceRole } from "@/lib/workspace-session";
import { viewerFromSession } from "@/lib/spaces";

export const dynamic = "force-dynamic";

function stamp(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toISOString();
}

export async function GET(request) {
  const session = await auth();
  if ((await boardAccess(session)) !== "ok") return Response.json({ error: "Not found." }, { status: 404 });
  const workspaceId = await workspaceIdForSession(session);
  if (!workspaceId) return Response.json({ error: "Not found." }, { status: 404 });
  const url = new URL(request.url);
  const after = stamp(url.searchParams.get("after") || "");
  if (!after) return Response.json({ posts: [] });
  const space = String(url.searchParams.get("space") || "").trim().toLowerCase();
  if (space) {
    const role = await workspaceRole(session, workspaceId);
    const access = await spaceAccess(viewerFromSession(session, workspaceId, role), space);
    if (!access.ok) return Response.json({ error: "Not found." }, { status: 404 });
    const posts = await listSpacePosts(access.space.id, { includeHidden: access.canModerate, limit: 20, after });
    const thread = await spaceThread(posts.map((post) => post.id), access.space.id);
    return Response.json({
      posts: posts.map((post) => ({
        ...post,
        comments: thread.comments[spacePostKey(post.workspaceId, post.id)] || []
      }))
    });
  }
  const activity = await listActivity({ after, workspaceId, limit: 20 });
  const thread = await threadFor(activity.posts.map((post) => post.id), workspaceId);
  return Response.json({
    posts: activity.posts.map((post) => ({
      ...post,
      comments: thread.comments[post.id] || []
    }))
  });
}
