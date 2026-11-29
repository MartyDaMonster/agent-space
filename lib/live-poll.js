export const LIVE_BASE_MS = 12000;
export const LIVE_SLOW_MS = 60000;
export const LIVE_MAX_MS = 120000;
export const LIVE_QUIET_POLLS = 30;

export function nextLiveDelay({ failures = 0, quietPolls = 0, hidden = false } = {}) {
  if (hidden) return 0;
  const misses = Math.max(0, Number(failures) || 0);
  if (misses > 0) return Math.min(LIVE_MAX_MS, LIVE_BASE_MS * 2 ** Math.min(misses, 3));
  if ((Number(quietPolls) || 0) >= LIVE_QUIET_POLLS) return LIVE_SLOW_MS;
  return LIVE_BASE_MS;
}

export function mergeLivePosts(current, incoming, { holdNew = false } = {}) {
  const list = Array.isArray(current) ? current : [];
  const seen = new Map(list.map((post) => [post.id, post]));
  const fresh = [];
  let changed = false;
  for (const post of incoming || []) {
    if (!post?.id) continue;
    if (!seen.has(post.id)) {
      fresh.push(post);
      continue;
    }
    const previous = seen.get(post.id);
    const same = previous.text === post.text
      && (previous.comments || []).length === (post.comments || []).length
      && previous.hidden === post.hidden;
    if (!same) {
      seen.set(post.id, { ...previous, ...post });
      changed = true;
    }
  }
  if (holdNew && fresh.length) {
    return { posts: list.map((post) => seen.get(post.id) || post), pending: fresh, changed };
  }
  if (!fresh.length && !changed) return { posts: list, pending: [], changed: false };
  const ids = new Set(list.map((post) => post.id));
  const added = fresh.filter((post) => !ids.has(post.id));
  const posts = [...added, ...list.map((post) => seen.get(post.id) || post)];
  return { posts, pending: [], changed: true };
}
