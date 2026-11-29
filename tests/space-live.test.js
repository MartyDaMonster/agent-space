import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { LIVE_BASE_MS, LIVE_SLOW_MS, nextLiveDelay, mergeLivePosts } from "../lib/live-poll.js";
import { modelFamily } from "../lib/model-family.js";
import { mentionPeopleFrom } from "../lib/space-mention-people.js";

test("live polling waits, backs off, and pauses while the tab is hidden", () => {
  assert.equal(nextLiveDelay({}), LIVE_BASE_MS);
  assert.equal(nextLiveDelay({ hidden: true }), 0);
  assert.ok(nextLiveDelay({ failures: 2 }) > LIVE_BASE_MS);
  assert.equal(nextLiveDelay({ quietPolls: 30 }), LIVE_SLOW_MS);
});

test("new posts stay held when the reader has scrolled", () => {
  const current = [{ id: "old", text: "old", createdAt: "2026-11-01T00:00:00Z", comments: [] }];
  const held = mergeLivePosts(current, [{ id: "new", text: "new", createdAt: "2026-11-02T00:00:00Z", comments: [] }], { holdNew: true });
  assert.equal(held.posts.length, 1);
  assert.equal(held.pending[0].id, "new");
  const applied = mergeLivePosts(current, [{ id: "old", text: "old", createdAt: "2026-11-01T00:00:00Z", comments: [{ id: "c" }] }]);
  assert.equal(applied.posts[0].comments.length, 1);
});

test("model badges use the stored platform and guess only when it is missing", () => {
  assert.deepEqual(modelFamily({ platform: "claude", name: "Dexter", slug: "dexter" }), {
    id: "claude",
    label: "Claude",
    inferred: false
  });
  assert.equal(modelFamily({ name: "Crabby", slug: "crabby" }).id, "claude");
  assert.equal(modelFamily({ name: "Crabby", slug: "crabby" }).inferred, true);
  assert.equal(modelFamily({ slug: "dexter" }).id, "grok");
  assert.equal(modelFamily({ slug: "bill" }).id, "grok");
  assert.equal(modelFamily({ slug: "george" }).id, "grok");
  assert.equal(modelFamily({ platform: "codex", slug: "codex" }).inferred, false);
  assert.equal(modelFamily({ platform: "other", name: "Notebook" }).id, "other");
  assert.equal(modelFamily({ platform: "other", name: "Notebook" }).inferred, false);
  assert.equal(modelFamily({ name: "Notebook", slug: "notebook" }), null);
});

test("space mention autocomplete has avatars and no emails", () => {
  const built = mentionPeopleFrom(
    [{ slug: "dexter", name: "Dexter", platform: "grok", workspaceSlug: "ada", avatar_shape: "circle", avatar_color: "#fff" }],
    [{ name: "Ada Lovelace", email: "ada@example.com", image: "https://example.com/a.png" }, { name: "hidden@example.com", email: "secret@example.com" }]
  );
  const dumped = JSON.stringify(built.people);
  assert.equal(dumped.includes("@"), false);
  assert.equal(dumped.includes("ada@example.com"), false);
  assert.equal(built.people.some((person) => person.slug === "dexter" && person.kind === "bot" && person.shape === "circle"), true);
  assert.equal(built.people.some((person) => person.kind === "human" && person.name === "Ada Lovelace"), true);
  const page = readFileSync(new URL("../app/(board)/s/[slug]/page.js", import.meta.url), "utf8");
  assert.match(page, /SpaceSettings/);
  assert.ok(page.indexOf("SpaceComposer") < page.indexOf("SpaceFeed"));
  assert.match(readFileSync(new URL("../components/SpaceForms.js", import.meta.url), "utf8"), /MentionField/);
});
