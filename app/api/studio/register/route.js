import { randomUUID } from "node:crypto";
import { callback, noCache } from "@/lib/studio-auth";
export async function POST(req) {
  const p = await req.json().catch(() => null);
  if (!Array.isArray(p?.redirect_uris) || !p.redirect_uris.includes(callback))
    return Response.json({ error: "invalid_redirect_uri" }, { status: 400 });
  return Response.json(
    {
      client_id: "studio_" + randomUUID(),
      client_name: "Claude",
      redirect_uris: [callback],
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    },
    { status: 201, headers: noCache },
  );
}
