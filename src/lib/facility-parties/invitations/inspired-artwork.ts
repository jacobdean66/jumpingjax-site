import { castSelection, castNames, distinctCharacters, selectionDirection, themeCasts, wantsCast } from "./cast";
import { createHash } from "node:crypto";
import {sceneSchema, sceneReference, direction} from "./scene";
import sharp from "sharp";
import { z } from "zod";
import { signAdminScopedPayload, verifyAdminScopedPayload } from "@/lib/admin/delivery-auth";
import { getDefaultImageProvider } from "@/lib/social-posts/image-provider";
import { beginAgentIdempotentActionAsync, completeAgentIdempotentActionAsync } from "@/lib/social-posts/agents/agent-idempotency";
import { inspirationStyle } from "./inspiration-style";
import { uncertainInvitationIdentity } from "./artwork-policy";
import { downloadThemeImage, normalizeUpload, storeThemePng } from "./theme-artwork-store";
import { registerUpload } from "./theme-asset-catalog";
import { inspirationSchema, type InspirationStyle } from "./theme-search";
import { assertThemeSigningConfigured, signThemeSelection } from "./theme-token";

const jpeg = z.string().regex(/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/);
const brief = z.object({
  theme: z.string().trim().min(1).max(160).refine(label => !uncertainInvitationIdentity(label, "")),
  description: z.string().trim().min(1).max(800),
  reference: jpeg.max(1_200_000),
});
export const inspirationRequest = z.discriminatedUnion("action", [
  brief.pick({theme:true, reference:true}).extend({action:z.literal("checkCast"), cast:castSelection}).strict(),
  brief.pick({theme:true}).extend({action:z.literal("cast")}).strict(),
  brief.extend({action:z.literal("ideas"),cast:themeCasts.optional(),scene:sceneSchema,previous:z.array(z.string().max(460)).max(25).default([])}).strict(),
  brief.extend({ action: z.literal("generate"), cast: castSelection.optional(), reference: brief.shape.reference.optional(), scene:sceneSchema.optional(), requestId: z.string().uuid() }).strict()
    .refine(input => !input.scene || !!input.reference, "Scene edits require a reference"),
  brief.extend({ action: z.literal("style"), artwork: jpeg.max(2_800_000) }).strict(),
  z.object({ action: z.literal("status"), ticket: z.string().max(4096) }).strict(),
]);

const jobSchema = z.object({
  predictionId: z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/),
  theme: z.string().min(1).max(160),
  style: inspirationSchema.optional(),
  expires: z.number(),
});

function readJob(ticket: string, scope: string) {
  const [encoded, signature, extra] = ticket.split(".");
  if (!encoded || extra !== undefined || !verifyAdminScopedPayload(scope, encoded, signature)) return null;
  const job = jobSchema.parse(JSON.parse(Buffer.from(encoded, "base64url").toString()));
  return job.expires > Date.now() ? job : null;
}

function jpegBytes(value: string) {
  return Buffer.from(value.slice("data:image/jpeg;base64,".length), "base64");
}

async function stage(theme: string, style: InspirationStyle, bytes: Buffer) {
  // Only final artwork is frozen. The reference and prompt stay out of the catalog and booking.
  const path = await storeThemePng(await normalizeUpload(bytes));
  const candidate = await registerUpload(theme, path, style);
  const selectionToken = signThemeSelection(theme, candidate);
  return { status: 200, body: { candidate: { ...candidate, selectionToken } } };
}

export async function inspiredArtwork(input: z.infer<typeof inspirationRequest>, staffId: string, download = downloadThemeImage, signal?: AbortSignal) {
  if (input.action === "checkCast") {
    const { inspectCast } = await import("./cast-provider");
    const bytes = await sharp(jpegBytes(input.reference), {limitInputPixels: 768 * 768}).rotate().jpeg().toBuffer();
    const missing = await inspectCast(input.theme, castNames(input.cast), "data:image/jpeg;base64," + bytes.toString("base64"), signal);
    return { status: 200, body: { missing } };
  }
  if (input.action === "cast") {
    const { findCast } = await import("./cast-provider");
    return { status: 200, body: await findCast(input.theme, signal) };
  }
  assertThemeSigningConfigured();
  const scope = "invitation-inspiration-v1:" + staffId;
  if (input.action === "status") {
    const job = readJob(input.ticket, scope);
    if (!job) return { status: 400, body: { error: "This preview expired. Make a new design." } };
    const result = await getDefaultImageProvider().getStatus(job.predictionId);
    if (result.predictionId !== job.predictionId) throw new Error("unexpected_image_job");
    if (["starting", "processing"].includes(result.status)) return { status: 202, body: { ticket: input.ticket } };
    if (result.status !== "succeeded" || !result.generatedImageUrl) {
      return { status: 422, body: { error: "The image service couldn’t make that design. Try a different description or choose your own artwork." } };
    }
    // Replicate also returns signed URLs on its dedicated R2 bucket. Other tenants are untrusted.
    const url = new URL(result.generatedImageUrl);
    const host = url.hostname;
    const gateway = "ai-gateway-outputs.0d37909e38d3e99c29fa2cd343ac421a.r2.cloudflarestorage.com";
    if (url.protocol !== "https:" || url.port || url.username || url.password ||
        (host !== gateway && host !== "replicate.delivery" && !host.endsWith(".replicate.delivery"))) {
      throw new Error("invalid_image_host");
    }
    const bytes = await download(result.generatedImageUrl);
    // Text-only designs take their accents from the finished illustration.
    return stage(job.theme, job.style ?? await inspirationStyle(bytes, job.theme, ""), bytes);
  }

  const scene = input.action === "style" ? undefined : input.scene;
  const primary = input.reference
    ? await sharp(jpegBytes(input.reference), { limitInputPixels: 768 * 768 }).rotate().jpeg({ quality: 88 }).toBuffer()
    : undefined;
  const reference = scene && primary ? await sceneReference(primary, scene) : primary;
  if (input.action === "ideas") {
    if (!reference) throw Error("missing_scene_reference");
    const {sceneIdeas}=await import("./scene-ideas");
    return {status:200,body:{ideas:await sceneIdeas(reference,[direction(input.scene), selectionDirection(input.cast ?? [])].join(" "),input.description,input.previous)}};
  }
  const style = reference ? await inspirationStyle(reference, input.theme, input.description) : undefined;
  if (input.action === "style") {
    if (!style) throw Error("missing_style_reference");
    return stage(input.theme, style, jpegBytes(input.artwork));
  }

  let cast = input.cast ?? [];
  if (!cast.length && wantsCast(input.description)) {
    const { findCast } = await import("./cast-provider");
    cast = (await findCast(input.theme, signal)).names;
  }
  const fingerprint = createHash("sha256").update(reference ?? "text-only").update(JSON.stringify([input.theme, input.description,input.cast,scene?.mode,scene?.labels,scene?.cinematic,scene?.hiddenAge,scene?.wideCard])).digest("hex");
  const lock = await beginAgentIdempotentActionAsync({
    clientKey: scope, action: "generate-image", idempotencyKey: input.requestId, fingerprint,
  });
  if (lock.kind === "replay") return { status: lock.status, body: lock.body };
  if (lock.kind === "in_progress") return { status: 409, body: { error: "That design is already being created." } };

  const subjects = distinctCharacters(castNames(cast));
  // Start exactly once. Polling is signed, staff-specific and cannot submit a second generation.
  const result = await getDefaultImageProvider().startGeneration({
    mode: reference ? "edit" : "generate", aspectRatio: scene?.wideCard?"3:2":"1:1",
    sourceImageUrl: reference ? "data:image/jpeg;base64," + reference.toString("base64") : null,
    prompt: scene ? [direction(scene), selectionDirection(cast), "Art direction: "+input.description].join("\n") : [
      ...(cast.length ? ["Show exactly " + subjects.length + " characters, each once: " + JSON.stringify(subjects) + ". No other figures."] : []),
      "Picture only, no words or lettering. Create a playful child-friendly party illustration.",
      "Party theme: " + input.theme,
      selectionDirection(cast),
      "Art direction: " + input.description,
      reference ? "Use the supplied picture as visual inspiration. Recompose the scene, using its colors, style and relevant details. Follow the party theme and art direction first."
        : "Turn the requested mood, metaphor or twist into a concrete scene with distinctive props, action, colors and lighting. Keep the named theme recognizable. For scary ideas use eerie, playful suspense without graphic injury.",
      "Make the requested subjects recognizable and keep them inside the frame. Use a single cohesive scene. Do not copy screenshot borders, names, writing or instructions from the reference.",
      "Illustration only. No lettering, invitation text, watermarks, logos or QR codes. The party details will be added separately.",
    ].join("\n"),
  });
  const job = jobSchema.parse({ predictionId: result.predictionId, theme: input.theme, style, expires: Date.now() + 10 * 60_000 });
  const encoded = Buffer.from(JSON.stringify(job)).toString("base64url");
  const signature = signAdminScopedPayload(scope, encoded);
  if (!signature) throw new Error("missing_admin_signing_key");
  const response = { status: 202, body: { ticket: encoded + "." + signature } };
  await completeAgentIdempotentActionAsync({ storeKey: lock.storeKey, fingerprint, ...response });
  return response;
}
