"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
export function Copy({ text, label }) {
  const [status, set] = useState("");
  return (
    <button
      type="button"
      className="btn btn-secondary"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          set("Copied");
        } catch {
          set("Clipboard unavailable");
        }
      }}
    >
      {status || label}
    </button>
  );
}
export function Refresh() {
  const router = useRouter();
  useEffect(() => {
    const tick = setInterval(() => {
      if (!document.hidden && !document.querySelector(".studio form:focus-within")) router.refresh();
    }, 30000);
    return () => clearInterval(tick);
  }, [router]);
  return null;
}

export function TaskType({ source }) {
  const [kind, setKind] = useState(source ? "figma" : "general");
  return (
    <>
      <label>
        Task type
        <select name="kind" value={kind} onChange={(event) => setKind(event.target.value)}>
          <option value="general">General · use any AI chat</option>
          <option value="figma">Figma · create a draft for review</option>
        </select>
      </label>
      {kind === "figma" && (
        <>
          <label>
            Approved source frame
            <input
              required
              name="source"
              type="url"
              defaultValue={source}
              placeholder="Figma link with node-id"
            />
          </label>
          <label>
            Separate draft destination
            <input required name="destination" type="url" placeholder="Figma sandbox frame link" />
          </label>
        </>
      )}
    </>
  );
}

export function TaskForm({ children, action }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);
  return (
    <form
      aria-busy={pending}
      onSubmit={async (event) => {
        event.preventDefault();
        const intent = event.nativeEvent.submitter?.value;
        if (!intent || pending) return;
        const data = new FormData(event.currentTarget);
        data.set("intent", intent);
        setPending(true);
        setError(false);
        try {
          const target = await action(data);
          if (target) window.location.assign(target);
        } catch {
          setError(true);
        } finally {
          setPending(false);
        }
      }}
    >
      {children}
      {pending && <small role="status">Saving…</small>}
      {error && <p role="alert">Couldn’t confirm the update. Refresh to check the task before retrying.</p>}
    </form>
  );
}
