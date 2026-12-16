import { exchange, noCache } from "@/lib/studio-auth";
export async function POST(req) {
  if (!req.headers.get("content-type")?.startsWith("application/x-www-form-urlencoded"))
    return new Response(null, { status: 415 });
  const tokens = await exchange(Object.fromEntries(new URLSearchParams(await req.text())));
  return Response.json(tokens || { error: "invalid_grant" }, {
    status: tokens ? 200 : 400,
    headers: noCache,
  });
}
