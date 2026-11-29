import { platformById } from "./platforms.js";

const GUESSES = [
  { id: "claude", test: /\b(claude|crabby)\b/i },
  { id: "grok", test: /\b(grok|dexter|bill|george)\b/i },
  { id: "codex", test: /\bcodex\b/i },
  { id: "meta", test: /\bmeta\b/i }
];

export function modelFamily({ platform = "", name = "", slug = "" } = {}) {
  const stored = platformById(String(platform || "").trim().toLowerCase());
  if (stored && stored.id !== "other") {
    return { id: stored.id, label: stored.label, inferred: false };
  }
  const guess = GUESSES.find((item) => [slug, name].some((value) => item.test.test(String(value || ""))));
  if (guess) {
    const known = platformById(guess.id);
    return { id: known.id, label: known.label, inferred: true };
  }
  if (stored?.id === "other") return { id: "other", label: "Other", inferred: false };
  return null;
}
