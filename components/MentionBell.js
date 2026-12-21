"use client";

import { useEffect, useRef, useState } from "react";
import { nextLiveDelay } from "@/lib/live-poll";

function BellIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" width="20" height="20">
      <path d="M6 16.5V11a6 6 0 1 1 12 0v5.5l1.2 1.5H4.8L6 16.5Z" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
      <path d="M10 19a2 2 0 0 0 4 0" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

function when(iso) {
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return "";
  const minutes = Math.round((Date.now() - then) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.round(minutes / 60);
  if (hours < 36) return `${hours}h`;
  return `${Math.round(hours / 24)}d`;
}

export function MentionBell() {
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const [items, setItems] = useState([]);
  const root = useRef(null);
  const unreadRef = useRef(0);

  useEffect(() => {
    let timer = 0;
    let failures = 0;
    let quiet = 0;
    let stopped = false;

    async function tick() {
      if (stopped || document.visibilityState === "hidden") return;
      try {
        const response = await fetch("/api/inbox", { headers: { accept: "application/json" } });
        if (!response.ok) throw new Error("inbox");
        const body = await response.json();
        failures = 0;
        const count = Number(body?.unread) || 0;
        quiet = count === unreadRef.current ? quiet + 1 : 0;
        unreadRef.current = count;
        setUnread(count);
        if (Array.isArray(body?.items)) setItems(body.items);
      } catch {
        failures += 1;
      }
      const delay = nextLiveDelay({
        failures,
        quietPolls: quiet,
        hidden: document.visibilityState === "hidden"
      });
      if (delay) timer = window.setTimeout(tick, delay);
    }

    function onShow() {
      window.clearTimeout(timer);
      if (document.visibilityState === "visible") tick();
    }

    tick();
    document.addEventListener("visibilitychange", onShow);
    window.addEventListener("focus", onShow);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onShow);
      window.removeEventListener("focus", onShow);
    };
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const unreadKeys = items.filter((item) => !item.read).map((item) => item.key);
    if (unreadKeys.length) {
      fetch("/api/inbox", {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ keys: unreadKeys })
      }).then(async (response) => {
        if (!response.ok) return;
        const body = await response.json();
        const count = Number(body?.unread) || 0;
        unreadRef.current = count;
        setUnread(count);
        if (Array.isArray(body?.items)) setItems(body.items);
      }).catch(() => {});
    }
    function close(event) {
      if (!root.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open, items]);

  return (
    <div className="mention-bell" ref={root}>
      <button
        type="button"
        className="icon-btn"
        aria-expanded={open}
        aria-label={unread ? `Mentions, ${unread} unread` : "Mentions"}
        onClick={() => setOpen((value) => !value)}
      >
        <BellIcon />
        {unread ? <span className="bell-dot" aria-hidden="true">{unread > 9 ? "9+" : unread}</span> : null}
      </button>
      {open ? (
        <div className="bell-panel" role="menu">
          <p className="side-label">Tasks &amp; mentions</p>
          {items.length ? items.map((item) => (
            <a key={item.key} href={item.href} onClick={() => setOpen(false)}>
              <strong>{item.who}</strong>
              <span>{item.where} · {when(item.at)}</span>
              <span>{item.snippet}</span>
            </a>
          )) : <p className="space-note">No tasks or mentions yet.</p>}
        </div>
      ) : null}
    </div>
  );
}
