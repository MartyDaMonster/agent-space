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
