import { auth } from "@/auth";
import { threadFor } from "@/lib/posts";
import { listActivity } from "@/lib/posts";
import { spaceAccess } from "@/lib/space-access";
import { listSpacePosts, spaceThread, spacePostKey, spaceFiles } from "@/lib/space-feed";
import { boardAccess, workspaceIdForSession, workspaceRole } from "@/lib/workspace-session";
import { namesForReactions } from "@/lib/reactions";
import { viewerFromSession, spaceParticipants } from "@/lib/spaces";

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
    // Reconcile the visible window, including deleted posts and reaction-only changes.
    const posts = await listSpacePosts(access.space.id, { includeHidden: access.canModerate, limit: 50, overviewOnly: url.searchParams.get("view") === "overview" });
    const ids=posts.map(post=>post.id);
    const [thread,files,people]=await Promise.all([
      spaceThread(ids,access.space.id),
      spaceFiles(ids,access.space.id,{kind:"human",id:String(session.user.email||"").toLowerCase(),workspaceId}),
      spaceParticipants(access.space.id)
    ]);
    return Response.json({snapshot:true,posts:posts.map(post=>{
      const key=spacePostKey(post.workspaceId,post.id);
      const names=namesForReactions(thread.reactions[key]||[],{bots:people.bots,humans:[]});
      return {...post,comments:thread.comments[key]||[],files:(files.posts[key]||[]).map(file=>({id:file.id,name:file.name})),
        reactionLine:Object.entries(names).map(([emoji,who])=>`${emoji} ${who.join(", ")}`).join("  ")};
    })});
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
