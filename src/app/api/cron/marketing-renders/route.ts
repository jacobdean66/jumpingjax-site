import { createServiceRoleClient } from "@/lib/supabase/admin";
import { checkJob } from "@/lib/social-posts/marketing-render";
export const maxDuration = 60;
// Recovery only. No path from this handler to generation or publication.
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret || req.headers.get("authorization") !== "Bearer " + secret)
    return new Response(null, { status: 401 });
  const db = createServiceRoleClient();
  await db
    .from("marketing_jobs")
    .update({
      state: "uncertain",
      detail:
        "Missing receipt. Check provider activity before another purchase.",
    })
    .eq("state", "submitting")
    .lt("created_at", new Date(Date.now() - 180000).toISOString());
  const { data, error } = await db
    .from("marketing_jobs")
    .select("id,owner_id")
    .eq("state", "processing")
    .not("prediction", "is", null)
    .gt("created_at", new Date(Date.now() - 3600000).toISOString())
    .order("updated_at")
    .limit(4);
  if (error) return Response.json({ ok: false }, { status: 503 });
  const results = await Promise.allSettled(
    data.map((row) => checkJob(row.id, row.owner_id)),
  );
  return Response.json(
    {
      checked: data.length,
      issues: results.filter((x) => x.status === "rejected").length,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
