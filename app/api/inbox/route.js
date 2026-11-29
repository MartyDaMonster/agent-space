import { auth } from "@/auth";
import { listInbox, markInboxRead } from "@/lib/inbox";
import { boardAccess } from "@/lib/workspace-session";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await auth();
  if ((await boardAccess(session)) !== "ok") return Response.json({ error: "Not found." }, { status: 404 });
  const inbox = await listInbox(session);
  return Response.json(inbox);
}

export async function POST(request) {
  const session = await auth();
  if ((await boardAccess(session)) !== "ok") return Response.json({ error: "Not found." }, { status: 404 });
  const body = await request.json().catch(() => ({}));
  const keys = Array.isArray(body?.keys) ? body.keys : [];
  await markInboxRead(session, keys);
  const inbox = await listInbox(session);
  return Response.json(inbox);
}
