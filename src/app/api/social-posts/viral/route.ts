import { checkPost } from "@/lib/viral/post-access";
import { mediaReview } from "@/lib/viral/media-review";
import { weeklyActivity } from "@/lib/viral/weekly-reader";
import { savedCharts } from "@/lib/viral/refresh";
import { trendList } from "@/lib/viral/now";
import { previewUrl } from "@/lib/viral/preview";
import { prepareStudio } from "@/lib/viral/studio";
import { verifyAdminOwnerAccess } from "@/lib/admin/session";
import { competitorFeed, handle } from "@/lib/viral/store";
export const maxDuration = 60;
export async function POST(req: Request) {
  const reply = (data: unknown, status = 200) =>
    Response.json(data, {
      status,
      headers: { "Cache-Control": "private, no-store" },
    });
  const auth = await verifyAdminOwnerAccess();
  if (!auth.ok || auth.identity.readOnly)
    return reply({ error: "Owner session required." }, 403);
  if (
    !req.headers.get("content-type")?.startsWith("application/json") ||
    ![
      "https://" + req.headers.get("host"),
      ...(process.env.NODE_ENV === "development"
        ? ["http://" + req.headers.get("host")]
        : []),
    ].includes(req.headers.get("origin") || "")
  )
    return reply({ error: "Send JSON from this site." }, 403);
  try {
    const raw = await req.text();
    if (raw.length > 3000000)
      return reply({ error: "Review sample too large." }, 413);
    const body = JSON.parse(raw);
    if (body.action === "reviewMedia") return reply(await mediaReview(body));
    if (raw.length > 32000) return reply({ error: "Shorten the input." }, 413);
    if (body.action === "checkPost")
      return reply(
        await checkPost(
          String(body.competitor).slice(0, 150),
          String(body.url).slice(0, 2000),
        ),
      );
    if (body.action === "weeklyActivity")
      return reply(await weeklyActivity(body.refresh === true));
    if (body.action === "competitorFeed")
      return reply(
        await competitorFeed(
          String(body.account || "").slice(0, 150),
          body.offset,
        ),
      );
    if (body.action === "trendCache") {
      const current = await savedCharts().catch(() => null);
      if (body.peek) return reply(current);
      if (current && Date.now() - Date.parse(current.checked) < 7 * 3600000)
        return reply(current);
      return reply(await trendList());
    }
    if (body.action === "trending") return reply(await trendList());
    if (body.action === "studio") {
      await prepareStudio(body.id, body.url);
      body.action = "load";
    }
    const result = await handle(body);
    if (result.history)
      await Promise.all(
        result.history.map(async (e) => {
          if (e.preview) e.preview = await previewUrl(e.id, e.preview);
        }),
      );
    return reply(result);
  } catch (e) {
    const msg =
      e instanceof Error ? e.message : (e as { message?: string })?.message;
    return reply(
      {
        error:
          msg &&
          /^(Daily research limit|Entry |Provide a business|Search running|Review failed|Open the saved|Install the business)/.test(
            msg,
          )
            ? msg
            : "Unable to complete this request. Refresh and retry.",
      },
      400,
    );
  }
}
