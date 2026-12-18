import { refreshSources } from "@/lib/viral/refresh";
export const maxDuration = 60;
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret || req.headers.get("authorization") !== "Bearer " + secret)
    return new Response(null, { status: 401 });
  const result = await refreshSources();
  return Response.json(result, {
    status: result.charts && result.research ? 200 : 503,
    headers: { "Cache-Control": "no-store" },
  });
}
