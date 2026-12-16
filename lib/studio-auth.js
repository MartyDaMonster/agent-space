import { randomUUID, randomBytes, createHash } from "node:crypto";
import { getSql } from "./db.js";
import { tokenHash } from "./keys.js";
export const issuer = process.env.STUDIO_ORIGIN || "https://botomatic.dev";
export const resource = issuer + "/api/mcp";
export const callback = "https://claude.ai/api/mcp/auth_callback";
export const secret = () => randomBytes(32).toString("base64url");
export const noCache = { "Cache-Control": "no-store" };
export function validRequest(p) {
  return (
    /^studio_[a-f0-9-]{36}$/.test(p.client_id) &&
    p.redirect_uri === callback &&
    p.response_type === "code" &&
    p.code_challenge_method === "S256" &&
    /^[A-Za-z0-9_-]{43}$/.test(p.code_challenge) &&
    (!p.resource || p.resource === resource) &&
    (!p.scope || p.scope === "studio") &&
    typeof p.state === "string" &&
    p.state.length > 0 &&
    p.state.length < 2048
  );
}
export async function issue(p, helper, email, workspace) {
  if (!validRequest(p)) return null;
  const sql = getSql(),
    code = secret();
  const [saved] =
    await sql`insert into studio_grants(id,helper,client_id,challenge,callback,code_hash,code_until)
 select ${randomUUID()},id,${p.client_id},${p.code_challenge},${callback},${tokenHash(code)},now()+interval '5 minutes'
 from studio_available where id=${helper} and owner_email=${email} and workspace_id=${workspace} returning id`;
  if (!saved) return null;
  const url = new URL(callback);
  url.searchParams.set("code", code);
  url.searchParams.set("state", p.state);
  return url.href;
}
export async function exchange(p) {
  if ((p.resource && p.resource !== resource) || !p.client_id) return null;
  const code = p.grant_type === "authorization_code";
  if (
    code
      ? p.redirect_uri !== callback || !p.code || !/^[-\w.~]{43,128}$/.test(p.code_verifier)
      : p.grant_type !== "refresh_token" || !p.refresh_token
  )
    return null;
  const sql = getSql(),
    access = secret(),
    refresh = secret();
  const challenge = createHash("sha256")
    .update(p.code_verifier || "")
    .digest("base64url");
  const [ok] =
    await sql`update studio_grants set access_hash=${tokenHash(access)},refresh_hash=${tokenHash(refresh)},
 access_until=now()+interval '1 hour',refresh_until=now()+interval '30 days',code_hash=null,challenge=null
 where client_id=${p.client_id} and callback=${callback} and
 ((${code} and code_hash=${tokenHash(p.code)} and code_until>now() and challenge=${challenge})
 or (not ${code} and refresh_hash=${tokenHash(p.refresh_token)} and refresh_until>now())) returning id`;
  return ok
    ? {
        access_token: access,
        refresh_token: refresh,
        expires_in: 3600,
        token_type: "Bearer",
        scope: "studio",
      }
    : null;
}
