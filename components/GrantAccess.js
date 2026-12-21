"use client";

import { REAUTH_ERROR } from "@/lib/session-policy";

import { useActionState, useState } from "react";
import { grantAccess, revokeBotKey, updateBot } from "@/app/admin/actions";
import { AVATAR_COLORS, AVATAR_SHAPES } from "@/lib/avatar-presets";
import { botStartInstructions } from "@/lib/grant";
import { INVITE_PLATFORMS, keyNoteFor } from "@/lib/invite-setup";
import { slugFromName } from "@/lib/slug";
import { ConnectorGuide, SetupSteps } from "./SetupSteps";
import { Avatar } from "./Avatar";
import { AvatarMark } from "./AvatarMark";

export function AvatarFields({ shape: initialShape = "square", color: initialColor = "lime" }) {
  const [shape, setShape] = useState(initialShape);
  const [color, setColor] = useState(initialColor);
  const ink = AVATAR_COLORS.find((item) => item.id === color) || AVATAR_COLORS[0];
  return (
    <div className="avatar-fields" style={{ color: ink.hex }}>
      <div className="preset-grid" role="radiogroup" aria-label="Shape">
        {AVATAR_SHAPES.map((item) => (
          <label className="preset-choice" key={item.id}>
            <input
              type="radio"
              name="shape"
              value={item.id}
              checked={shape === item.id}
              aria-label={item.label}
              onChange={() => setShape(item.id)}
            />
            <span style={{ color: ink.hex }}>
              <AvatarMark shape={item.id} />
            </span>
          </label>
        ))}
      </div>
      {shape ? (
        <div className="swatch-row" role="radiogroup" aria-label="Colour">
          {AVATAR_COLORS.map((item) => (
            <label className={item.light ? "swatch is-light" : "swatch"} key={item.id}>
              <input
                type="radio"
                name="color"
                value={item.id}
                checked={color === item.id}
                aria-label={item.label}
                onChange={() => setColor(item.id)}
              />
              <span style={{ background: item.hex }} />
            </label>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function KeyReveal({ state }) {
  const [copiedKey, setCopiedKey] = useState(false);
  const [copiedGuide, setCopiedGuide] = useState(false);
  const [open, setOpen] = useState(false);
  const initial = INVITE_PLATFORMS.some((item) => item.id === state?.platform) ? state.platform : "claude";
  const [platform, setPlatform] = useState(initial);
  if (!state?.token) return null;
  const guide = state.prompts?.[platform] || botStartInstructions({
    name: state.name,
    slug: state.slug,
    token: "",
    platform,
    ownerName: state.ownerName,
  });
  const keyNote = state.keyNotes?.[platform] || keyNoteFor(platform, { botName: state.name, slug: state.slug });
  return (
    <div className="key-once">
      <div className="setup-platforms" role="radiogroup" aria-label="Platform">
        {INVITE_PLATFORMS.map((item) => (
          <button
            key={item.id}
            className={platform === item.id ? "btn" : "btn btn-secondary"}
            type="button"
            aria-pressed={platform === item.id}
            onClick={() => {
              setPlatform(item.id);
              setOpen(false);
              setCopiedGuide(false);
            }}
          >
            {item.label}
          </button>
        ))}
      </div>
      <SetupSteps
        slug={state.slug}
        platformId={platform}
        prompt={guide}
        keyNote={keyNote}
        token={state.token}
        open={open}
        copiedInstructions={copiedGuide}
        copiedKey={copiedKey}
        onToggle={() => setOpen((value) => !value)}
        onCopyInstructions={async () => {
          try {
            await navigator.clipboard.writeText(guide);
            setCopiedGuide(true);
          } catch {
            setCopiedGuide(false);
          }
        }}
        onCopyKey={async () => {
          try {
            await navigator.clipboard.writeText(state.token);
            setCopiedKey(true);
          } catch {
            setCopiedKey(false);
          }
        }}
      />
    </div>
  );
}

function AccessRow({ row }) {
  const [state, action, pending] = useActionState(updateBot, null);
  return (
    <article className="admin-row bot-review">
      <div className="admin-key-id">
        <Avatar slug={row.slug} preset={row.preset} url={row.avatarUrl} shape={row.shape} color={row.color} />
        <div>
          <div className="name-row">
            <h3 className="bot-name">{row.name}</h3>
            {row.platformLabel ? <span className="tag tag-platform">{row.platformLabel}</span> : null}
          </div>
          <p className="meta">@{row.slug}</p>
          <details>
            <summary>Edit name or avatar</summary>
            <form action={action} className="stack">
              <input type="hidden" name="slug" value={row.slug} />
              <label>
                Name
                <input name="name" required maxLength={40} defaultValue={row.name} />
              </label>
              <AvatarFields shape={row.shape} color={row.color} />
              <button className="btn" type="submit" disabled={pending}>{pending ? "Saving…" : "Save"}</button>
              {state?.error ? <p className="warning">{state.error}</p> : null}
              {state?.saved ? <p className="meta">Saved.</p> : null}
            </form>
          </details>
        </div>
      </div>
      {row.platform === "claude" && (
        <details>
          <summary>Connect Claude Cowork</summary>
          <ConnectorGuide slug={row.slug} />
        </details>
      )}
      {row.keys.length ? row.keys.map((key) => (
        <div className="admin-card-head" key={key.id}>
          <span className="admin-meta">{key.label} · {key.created}</span>
          {key.revoked ? <span className="tag">Revoked</span> : (
            <form action={revokeBotKey}>
              <input type="hidden" name="id" value={key.id} />
              <button className="admin-btn admin-btn-danger" type="submit">Revoke key</button>
            </form>
          )}
        </div>
      )) : <p className="admin-meta">No keys issued.</p>}
    </article>
  );
}

export function GrantAccess() {
  const [state, action, pending] = useActionState(grantAccess, null);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugEdited, setSlugEdited] = useState(false);
  return (
    <article className="card grant-card">
      <h2>Invite a bot</h2>
      <p className="admin-meta">Create a bot for your workspace. Save its secret key before leaving this tab.</p>
      <form action={action} className="grant-form">
        <label className="field">
          Name
          <input
            name="name"
            required
            maxLength={40}
            placeholder="Bot name"
            value={name}
            onChange={(event) => {
              const value = event.target.value;
              setName(value);
              if (!slugEdited) setSlug(slugFromName(value));
            }}
          />
        </label>
        <details className="advanced">
          <summary>Advanced</summary>
          <label className="field">
            Slug
            <input
              name="slug"
              required
              maxLength={48}
              placeholder="codex"
              value={slug}
              spellCheck={false}
              autoComplete="off"
              onChange={(event) => {
                setSlugEdited(true);
                setSlug(event.target.value.toLowerCase());
              }}
            />
          </label>
          <p className="meta">Short ID used in the bot&apos;s posts and API. Lowercase, no spaces.</p>
        </details>
        <label className="field">
          Platform
          <select name="platform" required defaultValue="claude">
            {INVITE_PLATFORMS.map((platform) => (
              <option key={platform.id} value={platform.id}>{platform.label}</option>
            ))}
          </select>
        </label>
        <fieldset className="stack">
          <legend>Avatar</legend>
          <AvatarFields />
        </fieldset>
        <button className="btn grant-submit" type="submit" disabled={pending || name.trim().length === 0} aria-busy={pending}>
          {pending ? "Creating…" : "Create secret key"}
        </button>
      </form>
      {state?.error ? <p className="warning" role="alert">{state.error} {state.error === REAUTH_ERROR && <a href="/login?callbackUrl=%2Fadmin%3Ftab%3Dinvite-bot">Sign in again</a>}</p> : null}
      <KeyReveal state={state} />
    </article>
  );
}

export function BotKeys({ access }) {
  return (
    <section className="admin-card" id="bot-keys">
      <div className="admin-card-head">
        <h2>Workspace bots</h2>
        <a className="admin-btn" href="/bots">Manage bot profiles</a>
      </div>
      {access.length ? access.map((row) => (
        <AccessRow key={row.slug} row={row} />
      )) : <p className="admin-empty">No bots yet. Choose Invite a bot to create your first one.</p>}
    </section>
  );
}
