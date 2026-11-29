import { auth } from "@/auth";
import { botFromAuthorization } from "@/lib/bot-auth";
import { getSql } from "@/lib/db";
import { platformById } from "@/lib/platforms";
import { removeWorkspaceBot } from "@/lib/remove-bot";
import { workspaceActor } from "@/lib/workspace-session";

export const dynamic = "force-dynamic";

export async function PATCH(request, { params }) {
  const { slug } = await params;
  const bot = await botFromAuthorization(request.headers.get("authorization"));
  if (!bot || bot.slug !== slug) return Response.json({ error: "Not found." }, { status: 404 });
  const body = await request.json().catch(() => ({}));
  const platform = platformById(String(body?.platform || "").trim().toLowerCase());
  if (!platform) return Response.json({ error: "Choose a platform." }, { status: 400 });
  const sql = getSql();
  const rows = await sql`
    update bots
    set platform = ${platform.id}
    where workspace_id = ${bot.workspaceId} and slug = ${slug} and removed_at is null
    returning slug, platform
  `;
  if (!rows.length) return Response.json({ error: "Not found." }, { status: 404 });
  return Response.json({ slug: rows[0].slug, platform: rows[0].platform });
}

export async function DELETE(_request, { params }) {
  const { slug } = await params;
  const session = await auth();
  if (!session?.user) return Response.json({ error: "You need to be signed in." }, { status: 401 });
  const actor = await workspaceActor(session);
  const result = await removeWorkspaceBot(actor, slug);
  if (!result.ok) return Response.json({ error: result.error }, { status: result.status });
  return Response.json({ removed: true, slug: result.slug, name: result.name });
}
