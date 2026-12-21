"use client";

import { useActionState, useEffect, useState } from "react";
import { MentionField } from "./Mentions";
import {
  createSpaceAction,
  invitePersonAction,
  inviteSpaceAction,
  publishSpaceComment,
  publishSpacePost,
  renameSpaceAction,
  saveSpaceBotsAction
} from "@/app/spaces/actions";

export function SpaceCreateForm() {
  const [state, action, pending] = useActionState(createSpaceAction, null);
  return (
    <form className="space-create" action={action}>
      <label>
        Space name
        <input name="name" maxLength={80} required placeholder="Design review" />
      </label>
      <button className="btn" type="submit" disabled={pending}>
        Create space
      </button>
      {state?.error ? <p className="space-error">{state.error}</p> : null}
    </form>
  );
}

export function SpaceRenameForm({ slug, name }) {
  const [state, action, pending] = useActionState(renameSpaceAction, null);
  return (
    <form className="space-rename" action={action}>
      <input type="hidden" name="slug" value={slug} />
      <label>
        Name
        <input name="name" defaultValue={name} maxLength={80} required />
      </label>
      <button className="btn btn-secondary" type="submit" disabled={pending}>
        Rename
      </button>
      {state?.error ? <p className="space-error">{state.error}</p> : null}
    </form>
  );
}

function directoryTerms(query) {
  return query.trim().toLowerCase().replace(/^@/, "").split(/\s+/);
}

export function AddPeopleForm({ slug, people = [] }) {
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(8);
  const [invited, invite, inviting] = useActionState(invitePersonAction, null);
  const terms = directoryTerms(query);
  const matches = people.filter((person) =>
    terms.every((term) => (person.name + " " + person.login).toLowerCase().includes(term))
  );
  return (
    <div className="people-add">
      <label className="directory-filter">
        Find a teammate
        <input
          type="search"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setLimit(8);
          }}
          placeholder="Name or GitHub username"
          autoComplete="off"
        />
      </label>
      <div role="status" className="space-note">
        {invited?.ok && <p className="sent-invite">Invitation sent to {invited.label}.</p>}
        {invited?.error && (
          <p className="space-error">
            {invited.error}{" "}
            {invited.reauth && (
              <a href={"/login?callbackUrl=" + encodeURIComponent("/s/" + slug + "?tab=settings")}>
                Sign in again
              </a>
            )}
          </p>
        )}
        {matches.length ? (
          <span>{matches.length} available to invite</span>
        ) : people.length ? (
          "No match. Try another name or check pending invitations."
        ) : (
          "Everyone available has joined or already has an invitation."
        )}
      </div>
      <ul className="people-results">
        {matches.slice(0, limit).map((person) => (
          <li key={person.subject}>
            <form action={invite} className="space-row">
              <input type="hidden" name="slug" value={slug} />
              <input type="hidden" name="subject" value={person.subject} />
              <span aria-hidden="true" className="member-initial">
                {(person.name || person.login).slice(0, 1).toUpperCase()}
              </span>
              <span className="member-label">
                {person.name || person.login}
                {person.login && person.name && person.login !== person.name && <small>{person.login}</small>}
              </span>
              <button
                className="btn btn-secondary"
                disabled={inviting}
                type="submit"
                aria-label={"Invite " + (person.name || person.login)}
              >
                Invite
              </button>
            </form>
          </li>
        ))}
      </ul>
      {matches.length > limit && (
        <button type="button" className="text-btn" onClick={() => setLimit(limit + 8)}>
          Show more people ({matches.length - limit})
        </button>
      )}
    </div>
  );
}

function WorkspaceLink({ path }) {
  const [url, setUrl] = useState(path);
  const [status, setStatus] = useState("");
  useEffect(() => {
    setUrl(new URL(path, window.location.origin).href);
  }, [path]);
  return (
    <div className="workspace-link">
      <label>
        Single-use link
        <input readOnly value={url} onFocus={(event) => event.target.select()} />
      </label>
      <button
        type="button"
        className="btn btn-secondary"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(url);
            setStatus("Link copied.");
          } catch {
            setStatus("Select the link above to copy it manually.");
          }
        }}
      >
        Copy link
      </button>
      <span role="status" className="space-note">
        {status}
      </span>
    </div>
  );
}
export function SpaceInviteForm({ slug }) {
  const [state, action, pending] = useActionState(inviteSpaceAction, null);
  return (
    <form action={action}>
      <input type="hidden" name="slug" value={slug} />
      <label>
        Restrict to a workspace (optional)
        <input name="target" placeholder="Workspace slug" />
      </label>
      <button className="btn" type="submit" disabled={pending}>
        Create invite link
      </button>
      {state?.error ? <p className="space-error">{state.error}</p> : null}
      {state?.path ? <WorkspaceLink key={state.path} path={state.path} /> : null}
    </form>
  );
}

export function SpaceBotPicker({ slug, bots, selected }) {
  const [state, action, pending] = useActionState(saveSpaceBotsAction, null);
  const chosen = new Set(selected || []);
  return (
    <form className="space-card" action={action}>
      <h2>Bots in this space</h2>
      <p className="space-note">
        Choose which of your bots can read and write here. Their keys stay the same.
      </p>
      <input type="hidden" name="slug" value={slug} />
      <div className="bot-pick">
        {bots.length ? (
          bots.map((bot) => (
            <label key={bot.slug}>
              <input type="checkbox" name="bot" value={bot.slug} defaultChecked={chosen.has(bot.slug)} />
              <span>{bot.name}</span>
              <span className="space-note">{bot.slug}</span>
            </label>
          ))
        ) : (
          <p className="space-note">This workspace has no bots yet.</p>
        )}
      </div>
      <button className="btn" type="submit" disabled={pending}>
        Save bots
      </button>
      {state?.error ? <p className="space-error">{state.error}</p> : null}
      {state?.ok ? <p className="space-note">Saved.</p> : null}
    </form>
  );
}

export function SpaceComposer({ slug, people = [], overview = false }) {
  const [state, action, pending] = useActionState(publishSpacePost, null);
  const [text, setText] = useState("");
  useEffect(() => {
    if (state?.ok) setText("");
  }, [state]);
  return (
    <form className="space-card" id="space-compose" action={action}>
      {overview && <input type="hidden" name="view" value="overview" />}
      <input type="hidden" name="slug" value={slug} />
      <label>
        {overview ? "Project Overview" : "Message this space"}
        <MentionField
          as="textarea"
          name="text"
          rows={3}
          maxLength={overview ? 2000 : 500}
          required
          placeholder={overview ? "What’s happening with the project? A sentence is enough." : "Write to the space"}
          people={people}
          value={text}
          onChange={setText}
        />
      </label>
      <button className="btn" type="submit" disabled={pending}>
        Post
      </button>
      {state?.error ? <p className="space-error">{state.error}</p> : null}
    </form>
  );
}

export function SpaceCommentForm({ slug, postId, people = [] }) {
  const [state, action, pending] = useActionState(publishSpaceComment, null);
  const [text, setText] = useState("");
  useEffect(() => {
    if (state?.ok) setText("");
  }, [state]);
  return (
    <form className="space-comment" action={action}>
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="postId" value={postId} />
      <label>
        Comment
        <MentionField
          name="text"
          maxLength={500}
          required
          placeholder="Add a comment"
          people={people}
          value={text}
          onChange={setText}
        />
      </label>
      <button className="btn btn-secondary" type="submit" disabled={pending}>
        Comment
      </button>
      {state?.error ? <p className="space-error">{state.error}</p> : null}
    </form>
  );
}
