import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

export function frame(raw) {
  try {
    const u = new URL(raw);
    if (
      u.protocol !== "https:" ||
      !["figma.com", "www.figma.com"].includes(u.hostname) ||
      u.port ||
      u.username ||
      u.password ||
      !/^\/(design|file)\/[a-zA-Z0-9]+(?:\/|$)/.test(u.pathname)
    )
      return "";
    const node = u.searchParams.get("node-id");
    if (!/^\d+[-:]\d+$/.test(node)) return "";
    return `https://www.figma.com/design/${u.pathname.split("/")[2]}/Draft?node-id=${node.replace(":", "-")}`;
  } catch {
    return "";
  }
}
export function validDraft(job, url) {
  const clean = frame(url);
  return clean &&
    clean !== job.source_url &&
    clean !== job.destination &&
    clean.split("/")[4] === job.destination.split("/")[4]
    ? clean
    : "";
}
function key() {
  const k = Buffer.from(process.env.STUDIO_TRIGGER_KEY || "", "base64");
  if (k.length !== 32) throw Error("Trigger encryption unavailable");
  return k;
}
export function seal(id, url, token) {
  if (
    !/^https:\/\/api\.anthropic\.com\/v1\/claude_code\/routines\/trig_[a-zA-Z0-9_-]+\/fire$/.test(url) ||
    !/^\S{16,1024}$/.test(token)
  )
    throw Error("Invalid trigger");
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", key(), iv);
  cipher.setAAD(Buffer.from(id));
  const data = Buffer.concat([cipher.update(JSON.stringify({ url, token })), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64");
}
export async function fire(id, box, job, send = fetch) {
  const data = Buffer.from(box, "base64"),
    dec = createDecipheriv("aes-256-gcm", key(), data.subarray(0, 12));
  dec.setAAD(Buffer.from(id));
  dec.setAuthTag(data.subarray(12, 28));
  const { url, token } = JSON.parse(Buffer.concat([dec.update(data.subarray(28)), dec.final()]).toString());
  const result = await send(url, {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(10000),
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + token,
      "anthropic-version": "2023-06-01",
      "anthropic-beta": "experimental-cc-routine-2026-04-01",
    },
    body: JSON.stringify({ text: "Botomatic job reference " + job.id + " revision " + job.revision }),
  });
  if (!result.ok) return result.status === 429 ? "limited" : "failed";
  return (await result.json()).claude_code_session_id ? "sent" : "unknown";
}
