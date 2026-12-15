import { issuer, resource } from "@/lib/studio-auth";
export function GET() {
  return Response.json({
    resource,
    authorization_servers: [issuer],
    scopes_supported: ["studio"],
    bearer_methods_supported: ["header"],
  });
}
