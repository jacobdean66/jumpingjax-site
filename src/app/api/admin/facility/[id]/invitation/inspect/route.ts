import { z } from "zod";
import sharp from "sharp";
import jsQR from "jsqr";
import { verifyAdminAccess } from "@/lib/admin/session";
import { privateJson, validateOwnerPost } from "@/lib/security/request-guard";
import { createServiceRoleClient } from "@/lib/supabase/admin";
import { recordInvitationEvent } from "@/lib/agent-manager/invitation-run";
import {
  inspect,
  observations,
} from "@/lib/facility-parties/invitations/quality";
import { loadFacilityInvitationView } from "@/lib/facility-parties/invitations/load-invitation";
import { invitationRevision } from "@/lib/facility-parties/invitations/admin-save";
import { invitationThemeSearchLimit } from "@/lib/facility-parties/invitations/theme-search-limit";
import { review } from "@/lib/facility-parties/invitations/visual-review";
export const maxDuration = 60;
const schema = z.object({
  revision: z.string().length(64),
  o: observations,
  jpeg: z
    .string()
    .max(3500000)
    .regex(/^data:image\/jpeg;base64,\/9j\//),
  ai: z.boolean(),
  format:z.enum(["single","letter","legal"]).default("single"),
});
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!(await verifyAdminAccess()).ok)
    return privateJson({ error: "Sign in again." }, 401);
  const guard = validateOwnerPost(req);
  if (guard) return guard;
  const { id } = await params;
  const input = schema.safeParse(await req.json().catch(() => null));
  if (!input.success || !z.string().uuid().safeParse(id))
    return privateJson({ error: "Render a smaller preview and retry." }, 400);
  const { o, jpeg, ai, revision } = input.data;
  const db = createServiceRoleClient();
  const { data: row } = await db
    .from("facility_bookings")
    .select("invitation,child_name,child_age,readable_date,readable_time,phone")
    .eq("id", id)
    .maybeSingle();
  const card = await loadFacilityInvitationView(id);
  if (!row || !card || invitationRevision(row.invitation) !== revision)
    return privateJson({ error: "Reload the latest invitation." }, 409);
  const image = Buffer.from(jpeg.split(",")[1], "base64");
  const raw = await sharp(image, { limitInputPixels: 8500000 })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
    .catch(() => null);
  if (!raw) return privateJson({ error: "Cannot open this render." }, 400);
  const { width, height } = raw.info;
  const pixels = new Uint8ClampedArray(
    raw.data.buffer,
    raw.data.byteOffset,
    raw.data.length,
  );
  o.qr =
    o.qr &&
    jsQR(pixels, width, height, { inversionAttempts: "dontInvert" })?.data ===
      card.waiverUrl;
  const library = () => db.from("invitation_design_library");
  const picture = card.snapshot.confirmedTheme;
  let vision;
  if (ai) {
    const limit = await invitationThemeSearchLimit(req);
    if (limit) return limit;
    const scene = picture
      ? (
          await library()
            .select("contents")
            .eq("booking_id", id)
            .eq("kind", "scene")
            .eq("contents->confirmedTheme->>imagePath", picture.imagePath)
            .order("updated_at", { ascending: false })
            .limit(1)
        ).data?.[0]?.contents
      : undefined;
    const masked = await sharp(image)
      .composite([
        {
          input: {
            create: {
              width: Math.ceil(width * 0.26),
              height: Math.ceil(height * 0.38),
              channels: 3,
              background: "white",
            },
          },
          gravity: "southeast",
        },
      ])
      .jpeg()
      .toBuffer();
    vision = await review(masked, {
      theme: picture?.label ?? card.snapshot.sourceText,
      subjects: scene?.sources?.map((t: { label: string }) => t.label),
      hiddenAge: scene?.hiddenAge ?? "not requested",
      note: "QR region masked for privacy",
    }).catch(() => undefined);
  }
  const original = {
    childName: row.child_name ?? "",
    childAge: row.child_age ?? "",
    dateLabel: row.readable_date ?? "",
    timeLabel: row.readable_time ?? "",
    customerPhone: row.phone ?? "",
  };

  const current = await library()
    .select("id,contents,inspection")
    .eq("booking_id", id)
    .eq("kind", "version")
    .order("updated_at", { ascending: false })
    .limit(1);
  const latest = current.data?.[0];
  const prior = latest?.inspection;
  if (
    !ai &&
    prior?.revision === revision &&
    prior.format===input.data.format &&
    prior.facts === invitationRevision(original)
  )
    vision = prior.vision;
  const result = inspect(card, original, o, vision);
  const inspection = {
    ...result,
    format:input.data.format,
    revision,
    checked: new Date().toISOString(),
    facts: invitationRevision(original),
  };
  const saved =
    latest && invitationRevision(latest.contents) === revision
      ? await library()
          .update({ inspection })
          .eq("id", latest.id)
          .eq("booking_id", id)
      : await library().insert({
          booking_id: id,
          kind: "version",
          title:
            card.snapshot.sourceText.slice(0, 160) || "Inspected invitation",
          contents: row.invitation ?? {},
          inspection,
        });
  if (saved.error)
    return privateJson({ error: "Could not archive inspection. Retry." }, 503);
  if (result.errors.length || (ai && !vision))
    await recordInvitationEvent("failed", {
      stage: "composition",
      category: result.errors.length
        ? "print_inspection"
        : "visual_inspection_unavailable",
      bookingId: id,
    });
  return privateJson({ result });
}
