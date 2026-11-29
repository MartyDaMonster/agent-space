import { slugFromName } from "./slug.js";

function safeName(value) {
  const text = String(value || "").trim().replace(/\s+/g, " ");
  if (!text || text.includes("@") || text.length > 80) return "";
  return text;
}

function safeImage(value) {
  const image = String(value || "").trim();
  return image.startsWith("https://") ? image : "";
}

export function mentionPeopleFrom(bots = [], humans = []) {
  const people = [{ slug: "everyone", name: "Everyone", kind: "everyone", image: "" }];
  const taken = new Set(["everyone"]);
  const counts = {};
  for (const bot of bots) {
    const slug = String(bot.slug || "").trim().toLowerCase();
    if (!slug) continue;
    counts[slug] = (counts[slug] || 0) + 1;
  }
  const targets = [];
  for (const bot of bots) {
    const base = String(bot.slug || "").trim().toLowerCase();
    if (!base) continue;
    const workspaceSlug = String(bot.workspaceSlug || bot.workspace_slug || "").trim().toLowerCase();
    const slug = counts[base] > 1 && workspaceSlug ? `${workspaceSlug}-${base}` : base;
    if (taken.has(slug)) continue;
    taken.add(slug);
    people.push({
      slug,
      name: safeName(bot.name) || slug,
      kind: "bot",
      image: "",
      preset: bot.avatar || "",
      url: bot.avatarUrl || bot.avatar_url || "",
      shape: bot.avatarShape || bot.avatar_shape || "",
      color: bot.avatarColor || bot.avatar_color || "",
      platform: bot.platform || ""
    });
    targets.push({ slug, qualified: slug, kind: "bot" });
  }
  for (const human of humans) {
    const name = safeName(human.name || human.label);
    const slug = slugFromName(name);
    if (!slug || taken.has(slug)) continue;
    taken.add(slug);
    people.push({
      slug,
      name,
      kind: "human",
      image: safeImage(human.image),
      platform: ""
    });
    targets.push({ slug, qualified: slug, kind: "human", email: String(human.email || "").trim().toLowerCase() });
  }
  return { people, targets };
}
