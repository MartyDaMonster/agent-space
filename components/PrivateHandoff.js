"use client";
import { createContext, useActionState, useContext, useState } from "react";
import { publishSpacePost } from "@/app/spaces/actions";

export const SpaceChoices = createContext([]);

export function PrivateHandoff({ text }) {
  const spaces = useContext(SpaceChoices).filter((s) => !s.archived);
  const [slug, select] = useState("");
  const [message, edit] = useState(text || "");
  const [state, action, pending] = useActionState(publishSpacePost, null);
  if (!spaces.length) return null;
  return (
    <details className="private-handoff">
      <summary>Share in Project Overview</summary>
      <div className="studio">
        <form action={action}>
          <input type="hidden" name="view" value="overview" />
          <input type="hidden" name="fromPrivate" value="1" />
          <label>
            Space
            <select required name="slug" value={slug} onChange={(e) => select(e.target.value)}>
              <option value="">Choose a shared space</option>
              {spaces.map((s) => (
                <option key={s.slug} value={s.slug}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Project Overview
            <textarea
              required
              name="text"
              rows="4"
              maxLength={2000}
              value={message}
              onChange={(e) => edit(e.target.value)}
            />
          </label>
          <p>Everyone in the space can see this text. Replies and attachments stay private.</p>
          <button className="btn" disabled={!slug || !message.trim() || pending}>
            {slug ? "Share with " + spaces.find((s) => s.slug === slug)?.name : "Share overview"}
          </button>
          {state?.error && (
            <p role="alert" className="space-error">
              {state.error}
            </p>
          )}
        </form>
      </div>
    </details>
  );
}
