import { issuer, noCache } from "@/lib/studio-auth";
import { getSql } from "@/lib/db";
import { bearerToken, tokenHash } from "@/lib/keys";
import { consumeRateLimit } from "@/lib/rate-limit";
import { rpc } from "@/lib/studio-mcp";
export async function POST(req) {
  const origin = req.headers.get("origin");
  if (origin && origin !== "https://claude.ai" && origin !== issuer)
    return new Response(null, { status: 403 });
  const token = bearerToken(req.headers.get("authorization")),
    sql = getSql();
  const [grant] = token
    ? await sql`select helper from studio_grants where access_hash=${tokenHash(token)} and access_until>now()`
    : [];
  if (!grant)
    return new Response(null, {
      status: 401,
      headers: {
        "WWW-Authenticate": `Bearer resource_metadata="${issuer}/.well-known/oauth-protected-resource/api/mcp"`,
      },
    });
  if (!(await consumeRateLimit(tokenHash(token))).ok) return new Response(null, { status: 429 });
  const result = await rpc(grant.helper, await req.json().catch(() => null));
  return result ? Response.json(result, { headers: noCache }) : new Response(null, { status: 202 });
}
