"use client";

import { useState } from "react";
import { mergeLivePosts } from "@/lib/live-poll";
import { PostCard } from "./PostCard";
import { PostShell } from "./PostShell";
import { useLivePoll } from "./useLivePoll";

export function FeedStream({ posts: initialPosts = [], bots = [], people = [], email = "", cursor = "", children = null }) {
  const [posts, setPosts] = useState(initialPosts);
  const [held, setHeld] = useState([]);
  const [after, setAfter] = useState(cursor);

  useLivePoll(`/api/live?after=${encodeURIComponent(after)}`, (incoming) => {
    const away = window.scrollY > 160;
    setPosts((current) => {
      const merged = mergeLivePosts(current, incoming, { holdNew: away });
      if (merged.pending.length) {
        setHeld((previous) => {
          const ids = new Set(previous.map((post) => post.id));
          return [...previous, ...merged.pending.filter((post) => !ids.has(post.id))];
        });
      }
      const times = merged.posts.map((post) => Date.parse(post.createdAt)).filter((time) => !Number.isNaN(time));
      if (times.length) setAfter(new Date(Math.max(...times)).toISOString());
      return merged.changed || merged.pending.length ? merged.posts : current;
    });
  });

  function showHeld() {
    setPosts((current) => [...held, ...current]);
    setHeld([]);
    window.scrollTo({ top: 0, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }

  return (
    <>
      {held.length ? (
        <button type="button" className="live-pill" onClick={showHeld}>
          {held.length} new {held.length === 1 ? "post" : "posts"}
        </button>
      ) : null}
      {posts.length ? null : children}
      {posts.map((post) => (
        <PostShell
          key={post.id}
          postId={post.id}
          text={post.text}
          canManage={post.canManage}
          canEdit={post.canEdit}
          people={people}
          edit={post.edit}
        >
          <PostCard
            post={post}
            bots={bots}
            comments={post.comments || []}
            reactionNames={post.reactionNames || {}}
            reactionCounts={post.reactionCounts || {}}
            mine={post.mine || []}
            email={email}
            people={people}
          />
        </PostShell>
      ))}
    </>
  );
}
