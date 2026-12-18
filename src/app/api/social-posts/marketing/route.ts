import { recoverAd, storeAd } from "@/lib/admin/ai-ads";
import { z } from "zod";
import { verifyAdminOwnerAccess } from "@/lib/admin/session";
import { createServiceRoleClient } from "@/lib/supabase/admin";
import { marketingDesk, bucket } from "@/lib/social-posts/marketing-library";
import {
  chooseProfile,
  quickProfiles,
  engines,
  shotPrompt,
} from "@/lib/social-posts/marketing";
import { beginJob, checkJob } from "@/lib/social-posts/marketing-render";
import { socialPostAdminRateLimitResponse } from "@/lib/social-posts/social-post-admin-rate-limit";
import { paidGenerationProtectionBlock } from "@/lib/social-posts/agents/agent-protection-mode";
import { evaluateEditedPromptCompliance } from "@/lib/social-posts/agents/agent-compliance-gate";
import { getSocialCampaign } from "@/lib/social-posts/social-campaigns";
import {
  createSocialPost,
  listSocialPosts,
} from "@/lib/social-posts/social-post-data";
import { SOCIAL_MEDIA_BUCKET } from "@/lib/social-posts/social-media-storage";
export const maxDuration = 60;
const fail = (error: string, status = 400) =>
  Response.json({ error }, { status });
const count = z.number().int().min(0).max(2147483647);
const key = z.string().min(1).max(220);
const title = z.string().trim().min(1).max(160);
const prompt = z.string().trim().min(1).max(1600);
const common = { title, prompt, campaign: key };
const uploads = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "video/mp4",
  "audio/mpeg",
  "audio/mp4",
  "audio/wav",
  "audio/webm",
  "audio/x-wav",
  "audio/ogg",
] as const;
const historyUrl = z
  .string()
  .max(4096)
  .refine((v) => !v || v.startsWith("https://"))
  .optional();
const requests = z.discriminatedUnion("op", [
  z.object({
    op: z.literal("history"),
    consent: z.literal("private-import"),
    id: z.string().regex(/^[a-zA-Z0-9_-]{1,120}$/),
    prompt: z.string().max(8000),
    duration: z.union([z.literal(5), z.literal(10)]),
    createdAt: z.string().datetime(),
    qualityMode: z.enum(["draft", "high"]),
    imageUrl: historyUrl,
    videoUrl: historyUrl,
  }),
  z.object({
    op: z.literal("archive"),
    source: z.enum(["memory", "references"]),
    offset: count,
  }),
  z.object({
    op: z.literal("rate"),
    id: key,
    vote: z.number().int().min(-1).max(1),
    views: count,
    responses: count,
    inquiries: count,
    bookings: count,
    spend: z.number().min(0).max(99999999),
    notes: z.string().max(500),
  }),
  z.object({
    op: z.literal("upload"),
    type: z.enum(uploads),
    ...{ title },
    size: count.min(1).max(52428800),
  }),
  z.object({
    op: z.literal("register"),
    title,
    id: z.string().uuid(),
    type: z.enum(uploads),
    prompt: z.string().max(1600).optional(),
  }),
  z.object({ op: z.literal("concept"), ...common }),
  z.object({
    op: z.literal("render"),
    ...common,
    id: z.string().uuid(),
    consent: z.literal("approve-one"),
    sources: z.array(key).min(1).max(3),
    mode: z.enum(quickProfiles),
    engine: z.enum(engines),
    image: z.boolean(),
    seconds: z.union([z.literal(5), z.literal(10)]),
    estimate: z.number(),
  }),
  z.object({ op: z.literal("check"), id: z.string().uuid() }),
  z.object({
    op: z.literal("draft"),
    ...common,
    caption: z.string().trim().min(1).max(2000),
    source: key,
    consent: z.literal("public-media"),
  }),
]);
export async function GET() {
  const auth = await verifyAdminOwnerAccess();
  if (!auth.ok || auth.identity.readOnly)
    return fail("Owner login required.", 403);
  try {
    return Response.json(await marketingDesk(auth.identity.id), {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch {
    return fail("Could not read the library.", 503);
  }
}
export async function POST(req: Request) {
  const auth = await verifyAdminOwnerAccess();
  if (!auth.ok || auth.identity.readOnly)
    return fail("Owner login required.", 403);
  const owner = auth.identity.id;
  const origin = req.headers.get("origin"),
    host = req.headers.get("host");
  if (
    !host ||
    !(
      origin === "https://" + host ||
      (process.env.NODE_ENV === "development" && origin === "http://" + host)
    )
  )
    return fail("Use Marketing Studio.", 403);
  if (Number(req.headers.get("content-length")) > 24000)
    return fail("Request is too large.");
  const result = requests.safeParse(await req.json().catch(() => null));
  if (!result.success)
    return fail("Check the required fields, permissions and file type.");
  const a = result.data,
    db = createServiceRoleClient();
  const limited = await socialPostAdminRateLimitResponse(req, {
    route: "/api/social-posts/marketing",
    category:
      a.op === "render"
        ? "generation"
        : a.op === "check" || a.op === "archive"
          ? "polling"
          : "draft",
  });
  if (limited) return limited;
  try {
    if (a.op === "history") {
      const missing = await storeAd("browser", {
        id: a.id,
        prompt: a.prompt,
        video_url: a.videoUrl,
        image_url: a.imageUrl,
        duration: a.duration,
        created_at: a.createdAt,
        model: a.qualityMode,
      });
      return Response.json({ missing });
    }
    if (a.op === "archive") {
      try {
        return Response.json(await recoverAd(a.source, a.offset));
      } catch {
        return fail(
          "Archive unavailable. Check that the old AI Ads database is online. Imported items are safe.",
          503,
        );
      }
    }
    if (a.op === "check") return Response.json(await checkJob(a.id, owner));
    if (a.op === "rate") {
      const { id, vote, views, responses, inquiries, bookings, spend, notes } =
        a;
      const r = await db.from("marketing_feedback").upsert({
        id,
        vote,
        views,
        responses,
        inquiries,
        bookings,
        spend,
        notes,
        updated_at: new Date().toISOString(),
      });
      if (r.error) throw Error();
      return Response.json({ ok: true });
    }
    if (a.op === "upload" || a.op === "register") {
      const id = a.op === "upload" ? crypto.randomUUID() : a.id;
      const path = "uploads/" + owner + "/" + id + "." + a.type.split("/")[1];
      const storage = db.storage.from(bucket);
      if (a.op === "upload") {
        const r = await storage.createSignedUploadUrl(path, { upsert: false });
        if (r.error) throw Error();
        return Response.json({ id, url: r.data.signedUrl });
      }
      const info = await storage.info(path);
      if (info.error || !info.data || info.data.metadata?.mimetype !== a.type)
        return fail("Verify the uploaded file and format.");
      const row = {
        id: "upload:" + id,
        title: a.title,
        storage_path: path,
        kind: a.type.split("/")[0],
        origin: "Uploads",
        prompt: a.prompt || null,
      };
      const r = await db
        .from("marketing_library")
        .upsert(row, { ignoreDuplicates: true, onConflict: "id" });
      if (r.error) throw Error();
      return Response.json({ id: row.id });
    }
    if (!getSocialCampaign(a.campaign)) return fail("Select a campaign.");
    if (a.op === "concept") {
      const id = "concept:" + crypto.randomUUID();
      const r = await db.from("marketing_library").insert({
        id,
        title: a.title,
        prompt: a.prompt,
        origin: "Saved idea",
        kind: "concept",
        campaign: a.campaign,
      });
      if (r.error) throw Error();
      return Response.json({ id });
    }
    const desk = await marketingDesk(owner);
    const approvedPrompt =
      a.op === "render" ? shotPrompt(a.prompt, a.mode) : a.prompt;
    const gate = evaluateEditedPromptCompliance({
      title: a.title,
      caption: a.op === "draft" ? a.caption : "Visual directions",
      prompt: approvedPrompt,
      campaignId: a.campaign,
      posts: await listSocialPosts(),
    });
    if (!gate.allowedToProceed || gate.decision !== "allow")
      return fail("Review the copy. " + gate.summary.slice(0, 350), 422);
    if (a.op === "render") {
      if (
        (await paidGenerationProtectionBlock()) ||
        !process.env.REPLICATE_API_TOKEN
      )
        return fail(
          "Generation is unavailable. Save your idea for later.",
          503,
        );
      const profile = chooseProfile(a.mode, a.engine, a.seconds, a.image);
      if (
        profile.estimate !== a.estimate ||
        (!a.image && profile.engine === "Nano Banana") ||
        (!a.image && a.sources.length > 1)
      )
        return fail("Check the engine and estimate.");
      const urls = a.sources.map(
        (id) => desk.items.find((x) => x.id === id && x.kind === "image")?.url,
      );
      if (urls.some((x) => !x))
        return fail("Use an available photo from the library.");
      return Response.json(
        await beginJob(
          {
            id: a.id,
            owner_id: owner,
            source_id: a.sources.join(","),
            title: a.title,
            prompt: approvedPrompt,
            campaign: a.campaign,
            ...profile,
          },
          urls as string[],
        ),
        { status: 202 },
      );
    }
    const item = desk.items.find((x) => x.id === a.source);
    if (!item?.url || !["image", "video"].includes(item.kind))
      return fail("Choose an image or video first.");
    let url = item.url;
    if (item.storage_path) {
      const path =
        "marketing/" +
        crypto.randomUUID() +
        "." +
        item.storage_path.split(".").pop();
      const copied = await db.storage
        .from(bucket)
        .copy(item.storage_path, path, {
          destinationBucket: SOCIAL_MEDIA_BUCKET,
        });
      if (copied.error) throw Error();
      url = db.storage.from(SOCIAL_MEDIA_BUCKET).getPublicUrl(path)
        .data.publicUrl;
    }
    const video = item.kind === "video";
    const post = await createSocialPost({
      title: a.title,
      goal: "Marketing Studio",
      prompt: a.prompt,
      caption: a.caption,
      campaign_id: a.campaign,
      media_type: item.kind,
      media_url: url,
      source_image_url: video ? null : url,
      platforms: ["facebook", "instagram"],
      post_placement: video ? "reel" : "feed",
    });
    return Response.json({ id: post.id }, { status: 201 });
  } catch {
    return fail(
      a.op === "render"
        ? "Could not confirm submission. Check Renders before retrying."
        : a.op === "check"
          ? "Status unavailable. Check again without starting another render."
          : "Could not confirm the save. Check the library before retrying.",
      502,
    );
  }
}
