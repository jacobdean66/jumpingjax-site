import { backSchema } from "@/lib/facility-parties/invitations/back";
import { revalidatePath } from "next/cache";
import { validateOwnerPost, privateJson } from "@/lib/security/request-guard";
import { studioSchema } from "@/lib/facility-parties/invitations/studio";
import { designSchema, detailsSchema } from "@/lib/facility-parties/invitations/details";
import { invitationHeadlineSchema } from "@/lib/facility-parties/invitations/correction";
import { invitationRevision, savePartyInvitation } from "@/lib/facility-parties/invitations/admin-save";
import { z } from "zod";
import { verifyAdminAccess } from "@/lib/admin/session";
import { isValidBookingId } from "@/lib/admin/booking-edit";
import { createServiceRoleClient } from "@/lib/supabase/admin";

const inputSchema = z.object({ backDesign: backSchema.optional(), studio: studioSchema.optional(), expectedRevision:z.string().regex(/^[a-f0-9]{64}$/).optional(), sourceText: z.string().trim().min(1).max(160), confirmationToken: z.string().min(1).max(18000), optionIndex: z.number().int().min(0).max(2) });

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await verifyAdminAccess();
  if (!auth.ok) return Response.json({ error: "Admin authentication required." }, { status: auth.reason === "missing_config" ? 503 : 401 });
  const { id } = await params;
  if (!isValidBookingId(id)) return Response.json({ error: "Invalid party ID." }, { status: 400 });
  const parsed = inputSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Invalid invitation selection." }, { status: 400 });
  if (parsed.data.studio || parsed.data.backDesign) {
    const rejected=validateOwnerPost(request);
    if(rejected) return rejected;
    if(!parsed.data.expectedRevision) return privateJson({error:"Reload before saving."},409);
  }
  const response = await savePartyInvitation(createServiceRoleClient(), id, parsed.data);
  if (response.ok) {
    revalidatePath(`/admin/facility/${id}/invitations`);
    revalidatePath("/admin/facility");
    revalidatePath(`/facility-parties/invitations/${id}`);
    revalidatePath(`/facility-parties/invitations/${id}/sheet`);
  }
  return response;
}

const editSchema = z.object({
  revision: z.string().regex(/^[a-f0-9]{64}$/),
  details: detailsSchema,
  backDesign: backSchema.optional(),
  studio: studioSchema.nullable().optional(),
  design: designSchema.nullable().optional(),
  customHeadline: invitationHeadlineSchema,
}).strict();

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await verifyAdminAccess();
  if (!auth.ok) return privateJson({ error: "Sign in to edit invitations." }, 401);
  const rejected = validateOwnerPost(request);
  if (rejected) return rejected;
  const { id } = await params;
  if (!isValidBookingId(id)) return privateJson({ error: "Invalid party ID." }, 400);
  const parsed = editSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return privateJson({ error: "Check required fields and use plain text." }, 400);

  const db = createServiceRoleClient();
  const { data: row, error } = await db.from("facility_bookings").select("status,invitation").eq("id", id).maybeSingle();
  if (error || !row) return privateJson({ error: "Could not load this party." }, error ? 503 : 404);
  if (row.status === "cancelled") return privateJson({ error: "This party was cancelled." }, 409);
  const { revision, details, customHeadline } = parsed.data;
  const conflict = () => privateJson({ error: "The invitation changed. Reload before saving your edits." }, 409);
  if (revision !== invitationRevision(row.invitation)) return conflict();
  const invitation = { ...row.invitation, ...(parsed.data.backDesign ? { backDesign: parsed.data.backDesign } : {}), studioRevision: crypto.randomUUID(), ...("studio" in parsed.data ? {studio:parsed.data.studio} : {}), ...("design" in parsed.data ? { design: parsed.data.design } : {}), details, customHeadline };
  let update = db.from("facility_bookings").update({ invitation }).eq("id", id).eq("status", row.status);
  update = row.invitation == null ? update.is("invitation", null) : row.invitation.studioRevision ? update.eq("invitation->>studioRevision",row.invitation.studioRevision) : update.eq("invitation", JSON.stringify(row.invitation));
  const result = await update.select("id").maybeSingle();
  if (result.error) return privateJson({ error: "Could not save your invitation. Try again." }, 503);
  if (!result.data) return conflict();
  revalidatePath(`/admin/facility/${id}/invitations`);
  revalidatePath(`/facility-parties/invitations/${id}`);
  revalidatePath(`/facility-parties/invitations/${id}/sheet`);
  return privateJson({ ok: true });
}
