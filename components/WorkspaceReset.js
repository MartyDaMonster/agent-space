"use client";
import { useActionState } from "react";
import { workspaceResetAction } from "@/app/admin/reset";

export function WorkspaceReset({ lastReset }) {
  const [plan, action, pending] = useActionState(workspaceResetAction, null);
  const c = plan?.counts;
  const empty = c && !Object.values(c).some(Boolean);
  return (
    <section className="admin-card workspace-reset" id="reset">
      <h2>Reset workspace</h2>
      {lastReset && !plan?.done && (
        <details>
          <summary>Last reset · {lastReset.date}</summary>
          <p>
            Archived {lastReset.counts.spaces} spaces, {lastReset.counts.projects} projects and{" "}
            {lastReset.counts.posts} private posts. Retired {lastReset.counts.bots} bots and revoked{" "}
            {lastReset.counts.keys} keys.
          </p>
          <p className="space-note">Backup reference · {lastReset.id}</p>
        </details>
      )}
      {plan?.done ? (
        <div role="status">
          <p>Reset complete. The database backup was verified. Your team can still sign in.</p>
          <p className="space-note">Backup reference · {plan.receipt}</p>
          <a href="/s/new">Create a space</a> · <a href="/admin?tab=invite-bot">Set up a new bot</a>
        </div>
      ) : (
        <>
          <p>Start fresh with the same people and logins. Review what will change before you reset.</p>
          {plan?.error && (
            <p role="alert" className="warning">
              {plan.error} {plan.reauth && <a href="/login?callbackUrl=/admin">Sign in again</a>}
            </p>
          )}
          {c && !empty && (
            <>
              <h3>{plan.name}</h3>
              <ul>
                <li>
                  Archive {c.spaces} spaces you host{c.spaces ? " · " + plan.spaces.join(", ") : ""}. Everyone
                  keeps read access.
                </li>
                <li>
                  Archive {c.projects} projects, {c.posts} private posts and {c.comments} replies.
                </li>
                <li>
                  Retire {c.bots} bots{c.bots ? " · " + plan.bots.join(", ") : ""} across all spaces. Revoke{" "}
                  {c.keys} bot keys and disconnect {c.connections} connector grants.
                </li>
              </ul>
              <p>
                Botomatic saves a verified database backup first. Files stay under their existing retention
                rules. Credentials cannot be restored. Stop external schedules separately.
              </p>
            </>
          )}
          {empty && <p role="status">This workspace is already clean.</p>}
          {c?.busy > 0 && <p role="alert">Finish or release the {c.busy} active tasks first.</p>}
          {c && !empty && !c.busy ? (
            <form className="grant-form" action={action} key={plan.receipt}>
              <input type="hidden" name="fingerprint" value={plan.fingerprint} />
              <label className="field">
                Type RESET {plan.slug} to confirm
                <input name="confirmation" autoComplete="off" required />
              </label>
              <div className="space-row">
                <button name="step" value="apply" className="btn btn-pink" disabled={pending}>
                  {pending ? "Checking…" : "Back up and reset"}
                </button>
                <a href="/admin">Cancel</a>
              </div>
            </form>
          ) : (
            <form action={action}>
              <button className="btn btn-secondary" disabled={pending}>
                {pending ? "Checking…" : "Review reset"}
              </button>
            </form>
          )}
        </>
      )}
    </section>
  );
}
