import { requireBot } from "@/lib/api-bot";
export async function GET(req) {
  const { bot, error } = await requireBot(req);
  return (
    error ||
    Response.json(
      { workspace: bot.workspaceId, slug: bot.slug, name: bot.name },
      { headers: { "Cache-Control": "no-store" } },
    )
  );
}
