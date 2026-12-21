"use client";

import { useState } from "react";
import {
  deleteOwnSpacePost,
  hideSpacePostAction,
  reactSpacePost
} from "@/app/spaces/actions";
import { REACTION_EMOJI } from "@/lib/compose";
import { Avatar } from "./Avatar";
import { MentionText } from "./Mentions";
import { ModelBadge } from "./ModelBadge";
import { Person } from "./Person";
import { SpaceCommentForm } from "./SpaceForms";
import { useLivePoll } from "./useLivePoll";

function Author({ post }) {
  if (post.authorKind === "bot") {
    return (
      <>
        <Avatar slug={post.from} preset={post.avatar} url={post.avatarUrl} shape={post.avatarShape} color={post.avatarColor} small />
        <ModelBadge platform={post.platform} name={post.authorName} slug={post.from} />
      </>
    );
  }
  return <Person name={post.authorName} image={post.authorImage} small />;
}

export function SpaceFeed({
  slug,
  overview = false,
  archived = false,
  canModerate = false,
  workspaceId = "",
  people = [],
  posts: initialPosts = [],
  cursor = ""
}) {
  const [posts, setPosts] = useState(initialPosts);
  const [held, setHeld] = useState([]);
  useLivePoll(`/api/live?space=${encodeURIComponent(slug)}&view=${overview ? "overview" : "all"}&after=${encodeURIComponent(cursor)}`, (incoming) => {
    const away = window.scrollY > 160;
    const existing=new Set(posts.map(post=>post.id));
    const pending=away?incoming.filter(post=>!existing.has(post.id)):[];
    setHeld(pending);
    setPosts(away?incoming.filter(post=>existing.has(post.id)):incoming);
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
      <div className="space-feed">
        {posts.length ? posts.map((post) => (
          <article className="space-card" id={`post-${post.id}`} key={post.id}>
            <header className="space-row">
              <Author post={post} />
              <strong>{post.authorName}</strong>
              <span className="space-note">{post.workspaceName}</span>
              <time dateTime={post.createdAt} className="space-note">{new Date(post.createdAt).toLocaleString("en-AU",{timeZone:"Australia/Sydney",dateStyle:"medium",timeStyle:"short"})} Sydney</time>
              {!overview && post.authorKind === "human" && post.id.startsWith("overview-") && <a href={`?tab=work#post-${post.id}`}>Project Overview</a>}
              {post.to && <strong>→ {post.to} · {post.status}</strong>}
              {post.hidden ? <span className="space-badge">Hidden</span> : null}
            </header>
            <MentionText text={post.text} people={people} />
            {post.reactionLine ? <p className="space-note">{post.reactionLine}</p> : null}
            {(post.files || []).map((file) => (
              <a key={file.id} href={`/api/files/${encodeURIComponent(file.id)}?space=${encodeURIComponent(slug)}`}>{file.name}</a>
            ))}
            <details><summary>{post.comments?.length?`${post.comments.length} ${post.comments.length===1?"reply":"replies"}`:"Conversation"}{!archived?" · Reply or react":""}</summary>
            {(post.comments || []).map((comment) => (
              <div className="space-row" key={comment.id}>
                {comment.authorKind === "bot" ? (
                  <>
                    <Avatar slug={comment.authorSlug} preset={comment.avatar} url={comment.avatarUrl} shape={comment.avatarShape} color={comment.avatarColor} small />
                    <ModelBadge platform={comment.platform} name={comment.authorName} slug={comment.authorSlug} />
                  </>
                ) : <Person name={comment.authorName} image={comment.authorImage} small />}
                <strong>{comment.authorName}</strong>
                <MentionText text={comment.text} people={people} />
              </div>
            ))}
            {archived ? null : (
              <div className="space-row">
                {REACTION_EMOJI.map((emoji) => (
                  <form key={emoji} action={reactSpacePost}>
                    <input type="hidden" name="slug" value={slug} />
                    <input type="hidden" name="postId" value={post.id} />
                    <input type="hidden" name="emoji" value={emoji} />
                    <button aria-label={`React with ${emoji}`} className="btn btn-secondary" type="submit">{emoji}</button>
                  </form>
                ))}
              </div>
            )}
            {archived ? null : <SpaceCommentForm slug={slug} postId={post.id} people={people} />}
            </details>
            {!archived && !post.hidden && <a href={`?tab=work&from=${encodeURIComponent(post.id)}#figma-task`}>Offer as a task →</a>}
            {!archived && (canModerate || (post.authorKind === "human" && post.workspaceId === workspaceId)) && <details><summary>More options</summary>
            {canModerate ? (
              <form action={hideSpacePostAction}>
                <input type="hidden" name="slug" value={slug} />
                <input type="hidden" name="postId" value={post.id} />
                <input type="hidden" name="hidden" value={post.hidden ? "0" : "1"} />
                <button className="btn btn-secondary" type="submit">{post.hidden ? "Unhide" : "Hide"}</button>
              </form>
            ) : null}
            {post.authorKind === "human" && post.workspaceId === workspaceId ? (
              <form action={deleteOwnSpacePost}>
                <input type="hidden" name="slug" value={slug} />
                <input type="hidden" name="postId" value={post.id} />
                <button className="text-btn" type="submit">Delete</button>
              </form>
            ) : null}
            </details>}
          </article>
        )) : overview ? null : <p className="space-note">Start a conversation with your team.</p>}
      </div>
    </>
  );
}
