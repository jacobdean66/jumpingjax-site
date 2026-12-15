import { invitationRevision } from "@/lib/facility-parties/invitations/admin-save";
import { z } from "zod";
import { verifyAdminAccess } from "@/lib/admin/session";
import { privateJson, validateOwnerPost } from "@/lib/security/request-guard";
import { createServiceRoleClient } from "@/lib/supabase/admin";
import {
  readConfirmedTheme,
  signConfirmedTheme,
} from "@/lib/facility-parties/invitations/theme-token";
import {
  libraryFrame,
  privateFreeLayout,
  type LibraryFrame,
} from "@/lib/facility-parties/invitations/design-library";
import { studioSchema } from "@/lib/facility-parties/invitations/studio";
import { confirmedThemeSchema } from "@/lib/facility-parties/invitations/theme-search";
import { invitationBookingStatus } from "@/lib/facility-parties/invitations/booking-status";
import { isUuid } from "@/lib/facility-parties/check-in";

const ref = z.object({
  sourceText: z.string().max(160),
  confirmationToken: z.string().max(18000),
});
const item = z.object({ id: z.string().uuid() });
const request = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("list"),
    page: z.number().int().min(0).max(500).default(0),
    search: z.string().max(100).default(""),
    kind: z
      .enum([
        "theme",
        "scene",
        "layout",
        "version",
        "template",
        "draft",
        "favorite",
        "all",
      ])
      .default("all"),
  }),
  item.extend({ action: z.literal("open") }),
  item.extend({
    action: z.literal("restore"),
    revision: z.string().length(64),
  }),
  item.extend({ action: z.literal("delete") }),
  item.extend({ action: z.literal("duplicate") }),
  item.extend({ action: z.literal("favorite"), favorite: z.boolean() }),
  z.object({
    action: z.literal("store"),
    kind: z.enum(["theme", "scene", "layout", "draft", "template"]),
    studio: studioSchema.optional(),
    picture: ref.optional(),
    sources: z
      .array(z.union([ref, z.object({ saved: z.string().max(120) })]))
      .max(3)
      .optional(),
    prompt: libraryFrame.shape.prompt,
    ideas: libraryFrame.shape.ideas,
    cinematic: libraryFrame.shape.cinematic,
    hiddenAge: libraryFrame.shape.hiddenAge,
  }),
]);
const fields = "id,title,kind,favorite,updated_at";
const invalid = () =>
  privateJson({ error: "Please choose a valid design." }, 400);
const failed = () =>
  privateJson({ error: "Design library unavailable. Please retry." }, 503);
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await verifyAdminAccess();
  if (!auth.ok)
    return privateJson({ error: "Sign in to access designs." }, 401);
  const reject = validateOwnerPost(req);
  if (reject) return reject;
  const { id } = await params;
  if (!isUuid(id) || Number(req.headers.get("content-length")) > 260000)
    return invalid();
  const parsed = request.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return invalid();
  const input = parsed.data;
  const db = createServiceRoleClient();
  const { data: party, error } = await db
    .from("facility_bookings")
    .select("status,invitation")
    .eq("id", id)
    .maybeSingle();
  if (error) return failed();
  if (!party || !invitationBookingStatus(party.status))
    return privateJson({ error: "Party unavailable." }, 404);
  const table = () => db.from("invitation_design_library");
  const scope = "booking_id.eq." + id + ",kind.eq.template";
  if (input.action === "list") {
    let q = table().select(fields).or(scope);
    if (input.search)
      q = q.ilike("title", "%" + input.search.replace(/[\\%_]/g, "\\$&") + "%");
    if (input.kind === "favorite") q = q.eq("favorite", true);
    else if (input.kind !== "all") q = q.eq("kind", input.kind);
    const { data, error } = await q
      .order("updated_at", { ascending: false })
      .order("id")
      .range(input.page * 12, input.page * 12 + 12);
    return error
      ? failed()
      : privateJson({ items: data.slice(0, 12), more: data.length > 12 });
  }
  if (input.action === "store") {
    const { kind, studio, picture } = input;
    if (
      (kind === "template" || kind === "draft" || kind === "layout") &&
      !studio
    )
      return invalid();
    const read = (r: z.infer<typeof ref>) =>
      readConfirmedTheme(r.confirmationToken, r.sourceText);
    const confirmed = picture
      ? read(picture)
      : confirmedThemeSchema.safeParse(party.invitation?.confirmedTheme).data;
    if ((picture || kind === "theme" || kind === "scene") && !confirmed)
      return privateJson(
        { error: "Confirm the picture again to archive it." },
        409,
      );
    const saved = confirmedThemeSchema.safeParse(
      party.invitation?.confirmedTheme,
    ).data;
    const sources = input.sources?.map((r) =>
      "saved" in r ? (saved?.imagePath === r.saved ? saved : null) : read(r),
    );
    if (sources?.some((s) => !s)) return invalid();
    let contents: LibraryFrame;
    if (kind === "template") {
      try {
        contents = { studio: privateFreeLayout(studio!) };
      } catch {
        return privateJson(
          { error: "Add a reusable layout layer first." },
          400,
        );
      }
    } else
      contents = libraryFrame.parse({
        studio,
        confirmedTheme: confirmed,
        prompt: input.prompt,
        ideas: input.ideas,
        sources,
        cinematic: input.cinematic,
        hiddenAge: input.hiddenAge,
      });
    const title =
      kind === "template"
        ? "Template " +
          studio!.paper +
          " · " +
          contents.studio!.layers.length +
          " layers"
        : confirmed?.label || "Invitation layout";
    const row = {
      title,
      kind,
      booking_id: kind === "template" ? null : id,
      contents,
      updated_at: new Date().toISOString(),
    };
    const result =
      kind === "draft"
        ? await table().upsert(
            { ...row, draft_key: id + ":" + auth.identity.id },
            { onConflict: "draft_key" },
          )
        : await table().insert(row);
    return result.error ? failed() : privateJson({ ok: true });
  }
  const { data: row, error: lookup } = await table()
    .select("id,kind,title,contents,booking_id,inspection")
    .eq("id", input.id)
    .or(scope)
    .maybeSingle();
  if (lookup) return failed();
  if (!row)
    return privateJson({ error: "This version is no longer available." }, 404);
  if (input.action === "restore") {
    if (row.kind !== "version" || row.booking_id !== id) return invalid();
    const conflict = () =>
      privateJson(
        { error: "Reload the current invitation before restoring." },
        409,
      );
    if (input.revision !== invitationRevision(party.invitation))
      return conflict();
    const previous = row.contents;
    const source = previous.confirmedTheme?.label ?? previous.sourceText;
    if (typeof source !== "string" || source.length > 160) return invalid();
    // Restore only the design from this reservation. Preserve current delivery preferences and booking data.
    const invitation = {
      ...party.invitation,
      studioRevision: crypto.randomUUID(),
    };
    for (const key of [
      "themeId",
      "optionIndex",
      "sourceText",
      "alternatesUsed",
      "colorHint",
      "confirmedTheme",
      "details",
      "customHeadline",
      "design",
      "studio",
      "approvedPrint",
    ]) {
      if (key in previous) invitation[key] = previous[key];
      else delete invitation[key];
    }
    let update = db
      .from("facility_bookings")
      .update({ invitation, party_theme: source })
      .eq("id", id)
      .eq("status", party.status);
    update =
      party.invitation == null
        ? update.is("invitation", null)
        : party.invitation.studioRevision
          ? update.eq(
              "invitation->>studioRevision",
              party.invitation.studioRevision,
            )
          : update.eq("invitation", JSON.stringify(party.invitation));
    const saved = await update.select("id").maybeSingle();
    if (saved.error) return failed();
    return saved.data ? privateJson({ ok: true }) : conflict();
  }
  if (input.action === "open") {
    const parsed = libraryFrame.safeParse({
      ...row.contents,
      studio: row.contents.studio ?? undefined,
      confirmedTheme: row.contents.confirmedTheme ?? undefined,
    });
    if (!parsed.success) return invalid();
    const { studio, confirmedTheme: theme, sources, ...meta } = parsed.data;
    const sign = (t: z.infer<typeof confirmedThemeSchema>) => ({
      sourceText: t.label,
      theme: t,
      confirmationToken: signConfirmedTheme(t),
    });
    return privateJson({
      studio,
      picture: theme ? sign(theme) : undefined,
      sources: sources?.map(sign),
      meta,
      inspection: row.inspection,
      revision: invitationRevision(party.invitation),
    });
  }
  const result =
    input.action === "delete"
      ? await table().delete().eq("id", row.id)
      : input.action === "favorite"
        ? await table().update({ favorite: input.favorite }).eq("id", row.id)
        : await table().insert({
            booking_id: row.booking_id,
            kind: row.kind === "draft" ? "layout" : row.kind,
            title: ("Copy of " + row.title).slice(0, 160),
            contents: row.contents,
          });
  return result.error ? failed() : privateJson({ ok: true });
}
