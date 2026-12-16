"use client";
import { createContext, useContext, useState } from "react";
import { studioAction } from "@/app/spaces/studio";
export const SpaceChoices = createContext([]);
export function PrivateHandoff({ text }) {
  const spaces = useContext(SpaceChoices).filter((s) => !s.archived);
  const [slug, select] = useState("");
  if (!spaces.length) return null;
  return (
    <details className="private-handoff">
      <summary>Hand off work</summary>
      <div className="studio">
        <form
          action={studioAction}
          onSubmit={(e) => {
            const field = e.currentTarget.elements.namedItem("submission");
            if (!field.value) field.value = crypto.randomUUID();
          }}
        >
          <input type="hidden" name="submission" />
          <label>
            Share a new brief with
            <select required name="slug" value={slug} onChange={(e) => select(e.target.value)}>
              <option value="">Choose a shared space</option>
              {spaces.map((s) => (
                <option key={s.slug} value={s.slug}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <p>
            Only the fields below will be shared. Remove anything private before posting. Your thread and
            attachments stay here.
          </p>
          <label>
            Task
            <input name="title" required maxLength={120} />
          </label>
          <label>
            Approved source frame
            <input type="url" required name="source" placeholder="Figma link with node-id" />
          </label>
          <label>
            Separate draft destination
            <input type="url" required name="destination" placeholder="Figma link with node-id" />
          </label>
          <label>
            Review the text and add acceptance checks
            <textarea required name="brief" rows="5" maxLength={2000} defaultValue={text} />
          </label>
          <button className="btn" disabled={!slug} name="action" value="new">
            Share with {spaces.find((s) => s.slug === slug)?.name || "…"}
          </button>
        </form>
      </div>
    </details>
  );
}
