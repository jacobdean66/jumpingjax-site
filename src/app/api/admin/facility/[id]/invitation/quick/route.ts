import { verifyAdminAccess } from "@/lib/admin/session";
import { isValidBookingId } from "@/lib/admin/booking-edit";
import { privateJson, validateOwnerPost } from "@/lib/security/request-guard";
import { createServiceRoleClient } from "@/lib/supabase/admin";
import {
  mayGenerate,
  usableTheme,
} from "@/lib/facility-parties/invitations/quick";
import { quickView } from "@/lib/facility-parties/invitations/quick-view";
import { z } from "zod";
type Context = { params: Promise<{ id: string }> };
export async function GET(_: Request, { params }: Context) {
  const { id } = await params;
  if (!(await verifyAdminAccess()).ok || !isValidBookingId(id))
    return privateJson({ error: "Unavailable" }, 403);
  return privateJson(await quickView(id));
}
export async function POST(req: Request, { params }: Context) {
  const { id } = await params;
  if (!(await verifyAdminAccess()).ok || !isValidBookingId(id))
    return privateJson({ error: "Unavailable" }, 403);
  const rejected = validateOwnerPost(req);
  if (rejected) return rejected;
  const parsed = z
    .object({
      revision: z.string(),
      action: z.enum(["gender", "generate", "theme"]),
      theme: z.string().trim().refine(usableTheme).optional(),
      gender: z.enum(["Boy", "Girl", "No preference"]).optional(),
      palette: z.enum(["Boy", "Girl", "No preference"]).optional(),
    })
    .safeParse(await req.json().catch(() => null));
  if (!parsed.success) return privateJson({ error: "Invalid option" }, 400);
  const input = parsed.data;
  let info = await quickView(id);
  const conflict = () =>
    privateJson({ error: "Party changed. Refresh and retry." }, 409);
  if (input.revision !== info.revision || info.busy) return conflict();
  const db = createServiceRoleClient();
  if (input.action === "theme") {
    if (!info.needsTheme || !input.theme) return conflict();
    const { data: current } = await db
      .from("facility_bookings")
      .select("party_theme,invitation")
      .eq("id", id)
      .single()
      .throwOnError();
    if (
      (current.party_theme?.trim() || "") !== info.theme ||
      !mayGenerate(current.invitation)
    )
      return conflict();
    let write = db
      .from("facility_bookings")
      .update({ party_theme: input.theme })
      .eq("id", id)
      .in("status", ["confirmed", "approved"]);
    write =
      current.party_theme == null
        ? write.is("party_theme", null)
        : write.eq("party_theme", current.party_theme);
    write =
      current.invitation == null
        ? write.is("invitation", null)
        : write.eq("invitation", JSON.stringify(current.invitation));
    const { data } = await write.select("id").maybeSingle().throwOnError();
    if (!data) return conflict();
    info = await quickView(id);
    // Future bookings may already have been queued by the theme change trigger.
    if (!info.canGenerate) return privateJson(info);
  }
  if (input.action === "gender" && input.gender) {
    await db
      .from("facility_bookings")
      .update({ child_gender: input.gender })
      .eq("id", id)
      .in("status", ["pending", "approved", "confirmed"])
      .select("id")
      .single()
      .throwOnError();
  } else if (
    (input.action === "generate" || input.action === "theme") &&
    info.canGenerate
  ) {
    const jobs = () => db.from("invitation_jobs");
    const values = {
      booking_id: id,
      state: "queued",
      request_id: crypto.randomUUID(),
      updated_at: new Date().toISOString(),
      palette: input.palette ?? null,
    };
    const { data } = await jobs()
      .update(values)
      .eq("booking_id", id)
      .in("state", ["review", "ready"])
      .select()
      .maybeSingle()
      .throwOnError();
    if (!data && (await jobs().insert(values)).error) return conflict();
  } else return conflict();
  return privateJson(await quickView(id));
}
