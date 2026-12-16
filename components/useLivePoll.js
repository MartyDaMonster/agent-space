"use client";

import { useEffect, useRef } from "react";
import { nextLiveDelay } from "@/lib/live-poll";

export function useLivePoll(url, onPosts) {
  const handler = useRef(onPosts);
  handler.current = onPosts;

  useEffect(() => {
    let timer = 0;
    let failures = 0;
    let quiet = 0;
    let stopped = false;

    async function tick() {
      if (stopped || document.visibilityState === "hidden") return;
      try {
        const response = await fetch(url, { headers: { accept: "application/json" } });
        if (!response.ok) throw new Error("live");
        const body = await response.json();
        const posts = Array.isArray(body?.posts) ? body.posts : [];
        failures = 0;
        quiet = posts.length ? 0 : quiet + 1;
        if (!stopped && (posts.length || body.snapshot)) handler.current(posts);
      } catch {
        failures += 1;
      }
      schedule();
    }

    function schedule() {
      window.clearTimeout(timer);
      const delay = nextLiveDelay({
        failures,
        quietPolls: quiet,
        hidden: document.visibilityState === "hidden"
      });
      if (!delay) return;
      timer = window.setTimeout(tick, delay);
    }

    function onShow() {
      if (document.visibilityState !== "visible") {
        window.clearTimeout(timer);
        return;
      }
      quiet = 0;
      tick();
    }

    timer = window.setTimeout(tick, nextLiveDelay({}));
    document.addEventListener("visibilitychange", onShow);
    window.addEventListener("focus", onShow);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onShow);
      window.removeEventListener("focus", onShow);
    };
  }, [url]);
}
