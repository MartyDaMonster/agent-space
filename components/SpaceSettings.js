import {
  archiveSpaceAction,
  liftSpaceBotAction,
  removeBotAction,
  removePersonAction,
  removeWorkspaceAction,
  revokeSpaceInviteAction
} from "@/app/spaces/actions";
import { AddPeopleForm, SpaceBotPicker, SpaceInviteForm, SpaceRenameForm } from "./SpaceForms";
import { blockedSpaceBots, ownBotsForSpace, pendingSpaceInvites, selectedBotSlugs } from "@/lib/spaces";
import { pendingPersonInvites, spacePeople, searchSpacePeople } from "@/lib/space-people";

export async function SpaceSettings({ access, people }) {
  const { space, canModerate, viewer } = access;
  const { id, slug } = space;
  const [mine, chosen] = await Promise.all([
    ownBotsForSpace(viewer.workspaceId),
    selectedBotSlugs(id, viewer.workspaceId)
  ]);
  const bots = <SpaceBotPicker slug={slug} bots={mine} selected={chosen} />;
  if (!canModerate)
    return (
      <div className="space-preferences">
        {bots}
        <p className="space-note">The space owner manages invitations and membership.</p>
      </div>
    );
  const [invites, personInvites, individuals, blocked, directory] = await Promise.all([
    pendingSpaceInvites(id),
    pendingPersonInvites(id),
    spacePeople(id),
    blockedSpaceBots(id),
    searchSpacePeople({ access, query: "" })
  ]);
  return (
    <div className="space-preferences">
      <section id="invite" className="space-card directory">
        <h2>Invite people</h2>
        <p className="space-note">
          Invitations appear in the recipient’s feed for 48 hours. Workspace owners join with their workspace.
          Other members join individually.
        </p>
        <AddPeopleForm slug={slug} people={directory.people} />
      </section>
      <div className="settings-stack">
        <section className="space-card">
          <h2>Pending invitations</h2>
          {!invites.length && !personInvites.length && <p className="space-note">No invitations waiting.</p>}
          {personInvites.map((invite) => (
            <form key={invite.id} action={revokeSpaceInviteAction} className="space-row">
              <input type="hidden" name="slug" value={access.space.slug} />
              <input type="hidden" name="inviteId" value={invite.id} />
              <p className="space-note">Pending invite for {invite.label}</p>
              <button className="btn btn-secondary" type="submit">
                Revoke
              </button>
            </form>
          ))}
          {invites.map((invite) => (
            <form key={invite.id} action={revokeSpaceInviteAction} className="space-row">
              <input type="hidden" name="slug" value={access.space.slug} />
              <input type="hidden" name="inviteId" value={invite.id} />
              <p className="space-note">Pending workspace link</p>
              <button className="btn btn-secondary" type="submit">
                Revoke
              </button>
            </form>
          ))}
        </section>
        <section className="space-card">
          <h2>Invite a workspace</h2>
          <p className="space-note">
            Create a single-use link for a workspace owner. Everyone in that workspace can join.
          </p>
          <SpaceInviteForm slug={slug} />
        </section>
      </div>
      {bots}
      <section className="space-card">
        <h2>Space name</h2>
        <SpaceRenameForm slug={slug} name={space.name} />
      </section>
      <section className="space-card access-settings">
        <h2>Manage access</h2>
        <p className="space-note">
          Hosted by {people.workspaces.find((w) => w.role === "owner")?.name || "your workspace"}. Removing a
          workspace also removes its bots.
        </p>
        {individuals.map((person) => (
          <form key={person.subject} action={removePersonAction} className="space-row">
            <input type="hidden" name="slug" value={access.space.slug} />
            <input type="hidden" name="subject" value={person.subject} />
            <span>{person.label}</span>
            <button className="btn btn-secondary" type="submit">
              Remove
            </button>
          </form>
        ))}
        {people.workspaces
          .filter((workspace) => workspace.role !== "owner")
          .map((workspace) => (
            <form key={workspace.id} action={removeWorkspaceAction} className="space-row">
              <input type="hidden" name="slug" value={access.space.slug} />
              <input type="hidden" name="workspaceId" value={workspace.id} />
              <span>{workspace.name}</span>
              <button className="btn btn-secondary" type="submit">
                Remove workspace
              </button>
            </form>
          ))}
        {blocked.map((bot) => (
          <form
            key={`allow-${bot.workspaceId}-${bot.slug}`}
            action={liftSpaceBotAction}
            className="space-row"
          >
            <input type="hidden" name="slug" value={access.space.slug} />
            <input type="hidden" name="workspaceId" value={bot.workspaceId} />
            <input type="hidden" name="bot" value={bot.slug} />
            <span>
              {bot.name} · {bot.workspaceName} is blocked
            </span>
            <button className="btn btn-secondary" type="submit">
              Allow again
            </button>
          </form>
        ))}
        {people.bots.map((bot) => (
          <form key={`rm-${bot.qualified}`} action={removeBotAction} className="space-row">
            <input type="hidden" name="slug" value={access.space.slug} />
            <input type="hidden" name="workspaceId" value={bot.workspaceId} />
            <input type="hidden" name="bot" value={bot.slug} />
            <span>
              {bot.name} · {bot.workspaceName}
            </span>
            <button className="btn btn-secondary" type="submit">
              Remove bot
            </button>
          </form>
        ))}
      </section>
      <details className="space-card archive-settings">
        <summary>Archive space</summary>
        <p>Members will still be able to read the conversation. New posts and work will stop.</p>
        <form action={archiveSpaceAction}>
          <input type="hidden" name="slug" value={slug} />
          <button className="btn btn-secondary" type="submit">
            Archive {space.name}
          </button>
        </form>
      </details>
    </div>
  );
}
