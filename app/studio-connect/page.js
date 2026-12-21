import { auth } from "@/auth";
import { redirect, notFound } from "next/navigation";
import { boardAccess, workspaceIdForSession, workspaceRole } from "@/lib/workspace-session";
import { validRequest, issue, connectionChoices, enrolHelper } from "@/lib/studio-auth";
async function owner() {
  const session = await auth();
  if ((await boardAccess(session)) !== "ok") notFound();
  const workspace = await workspaceIdForSession(session);
  if (!workspace || (await workspaceRole(session, workspace)) !== "owner") notFound();
  return {
    workspace,
    name: (session.user.name || "Workspace owner").split("@")[0].slice(0, 60),
    email: session.user.email.toLowerCase(),
  };
}
export default async function Connect({ searchParams }) {
  const p = await searchParams;
  if (!validRequest(p)) notFound();
  const { workspace, email } = await owner();
  const choices = await connectionChoices(workspace, email);
  async function approve(data) {
    "use server";
    const actor = await owner();
    if (actor.workspace !== workspace || actor.email !== email) notFound();
    const pair = choices[Number(data.get("helper"))];
    if (!data.get("helper") || !pair) notFound();
    const helper = pair.id || (await enrolHelper(workspace, email, actor.name, pair.space, pair.slug));
    if (!helper) notFound();
    const target = await issue(p, helper, email, workspace);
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
            <select name="helper" required defaultValue={choices.length === 1 ? "0" : ""}>
              <option value="" disabled>
                Choose a connection
              </option>
              {choices.map((c, index) => (
                <option key={index} value={index}>
                  {c.name} · {c.bot_name}
                  {!c.id ? " · New helper" : ""}
                </option>
              ))}
            </select>
          </label>
          {choices.some((c) => !c.id) && (
            <p>
              Selecting a new helper makes it available for offers. You approve each job. Your daily limit
              defaults to one job across your bots.
            </p>
          )}
          <p>
            Claude can renew this connection for 90 days after each successful sign-in or renewal. Revoke it
            anytime in People &amp; bots.
          </p>
          <button className="btn">Allow Claude</button>
        </form>
      ) : (
        <>
          <p>
            Add your Claude bot under Space settings → Bots in this space. Return here and refresh to finish.
          </p>
          <a href="/s/new" target="_blank" rel="noreferrer">
            Create a space
          </a>
          <a href="/admin?tab=invite-bot" target="_blank" rel="noreferrer">
            Create a bot
          </a>
          <a className="btn" href={"?" + new URLSearchParams(p).toString()}>
            Check again
          </a>
        </>
      )}
      <a href="/">Cancel</a>
    </section>
  );
}
