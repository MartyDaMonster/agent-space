import { issuer } from "@/lib/studio-auth";
export function GET() {
  return Response.json({
    issuer,
    authorization_endpoint: issuer + "/studio-connect",
    token_endpoint: issuer + "/api/studio/token",
    registration_endpoint: issuer + "/api/studio/register",
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    scopes_supported: ["studio"],
  });
}
