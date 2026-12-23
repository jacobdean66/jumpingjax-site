import { videoBudget } from "@/lib/social-posts/modal-budget";
import { NextRequest, NextResponse } from "next/server";
import { verifyAdminAccess } from "@/lib/admin/session";
import { createServiceRoleClient } from "@/lib/supabase/admin";
import { getSocialPostById } from "@/lib/social-posts/social-post-data";

const reply = (data: unknown, status = 200) =>
  NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    if (
      !req.headers.get("content-type")?.startsWith("application/json") ||
      req.headers.get("sec-fetch-site") === "cross-site"
    )
      return reply({ error: "Same-origin JSON required." }, 403);
    const { token, action, jobId, checked } = await req.json();
    const auth = await verifyAdminAccess(token);
    if (!auth.ok || auth.role !== "owner")
      return reply({ error: "Owner login required." }, 403);
    const { id } = await context.params;
    const db = createServiceRoleClient();
    const jobs = () => db.from("modal_video_jobs");
    if (action === "cancel" || action === "approve") {
      const post = await getSocialPostById(id);
      if (!post || post.status !== "draft")
        return reply({ error: "Draft no longer available." }, 409);
      const approve = action === "approve";
      if (
        approve &&
        (!post.approved_image_url ||
          checked !== true ||
          post.image_generation_prompt !== post.prompt ||
          post.generated_image_url !== post.approved_image_url ||
          post.source_image_url !== post.original_image_url)
      )
        return reply(
          {
            error:
              "Review the current source, motion, accuracy and call to action first.",
          },
          409,
        );
      let update = jobs()
        .update(
          approve
            ? { state: "approved", approved_at: new Date().toISOString() }
            : { state: "canceling" },
        )
        .eq("id", jobId)
        .eq("post_id", id);
      if (approve)
        update = update
          .eq("state", "review")
          .eq("spec->>approved", post.approved_image_url);
      else
        update = update.in("state", [
          "queued",
          "starting",
          "rendering",
          "reviewing",
        ]);
      const { data, error } = await update.select("id").single();
      if (error || !data)
        return reply({ error: "Job changed. Refresh its status." }, 409);
    } else if (action !== "list")
      return reply({ error: "Unknown action." }, 400);
    const { data: control, error } = await db
      .from("modal_video_control")
      .select("*")
      .single();
    if (error) throw error;
    const { data, error: readError } = await jobs()
      .select(
        "id,engine,state,detail,reserve,created_at,metrics,reviews,result,spec",
      )
      .eq("post_id", id)
      .order("created_at", { ascending: false })
      .limit(30);
    if (readError) throw readError;
    const history = await Promise.all(
      data.map(async ({ result, spec, ...row }) => {
        let url;
        if (
          result &&
          ["review", "approved"].includes(row.state) &&
          result === id + "/" + row.id + ".mp4"
        ) {
          const signed = await db.storage
            .from("modal-video-private")
            .createSignedUrl(result, 3600);
          if (signed.error) throw signed.error;
          url = signed.data.signedUrl;
        }
        return {
          ...row,
          url,
          still: spec.approved,
          validUntil: Date.now() + 3500000,
          seconds: spec.seconds,
          quality: spec.quality,
          aspect: spec.aspect,
        };
      }),
    );
    const holds = control.cycle_start
      ? await jobs()
          .select("reserve")
          .gte("created_at", control.cycle_start)
          .throwOnError()
      : { data: [] };
    return reply({
      history,
      ...videoBudget(
        control,
        holds.data.map((h) => h.reserve),
      ),
    });
  } catch {
    return reply(
      {
        error: "Video history unavailable. Reconnect to check before retrying.",
      },
      503,
    );
  }
}
