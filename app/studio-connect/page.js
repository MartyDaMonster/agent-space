import { auth } from "@/auth";
import { redirect, notFound } from "next/navigation";
import { getSql } from "@/lib/db";
import { boardAccess, workspaceIdForSession, workspaceRole } from "@/lib/workspace-session";
import { validRequest, issue } from "@/lib/studio-auth";
async function owner() {
  const session = await auth();
  if ((await boardAccess(session)) !== "ok") notFound();
  const workspace = await workspaceIdForSession(session);
  if (!workspace || (await workspaceRole(session, workspace)) !== "owner") notFound();
  return { workspace, email: session.user.email.toLowerCase() };
}
export default async function Connect({ searchParams }) {
  const p = await searchParams;
  if (!validRequest(p)) notFound();
  const { workspace, email } = await owner(),
    sql = getSql();
  const choices =
    await sql`select a.id,a.bot_name,s.name from studio_available a join spaces s on s.id=a.space_id where a.workspace_id=${workspace} and a.owner_email=${email}`;
  async function approve(data) {
    "use server";
    const actor = await owner();
    const target = await issue(p, data.get("helper"), actor.email, actor.workspace);
    if (!target) notFound();
    redirect(target);
  }
  return (
    <section className="space-card studio">
      <h1>Connect Claude</h1>
      <p>
        Claude can claim approved Figma jobs, save draft links and send work for review for one bot in one
        space. This connection cannot read your private feed. Disconnect in People &amp; bots.
      </p>
      {choices.length ? (
        <form action={approve}>
          <label>
            Space and bot
            <select name="helper" required defaultValue="">
              <option value="" disabled>
                Choose a connection
              </option>
              {choices.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} · {c.bot_name}
                </option>
              ))}
            </select>
          </label>
          <button className="btn">Allow Claude</button>
        </form>
      ) : (
        <p>Set up your helper in a shared space under People &amp; bots first.</p>
      )}
      <a href="/">Cancel</a>
    </section>
  );
}
