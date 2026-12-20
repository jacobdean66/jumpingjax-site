import "server-only";
import { createServiceRoleClient } from "@/lib/supabase/admin";
import { printedPartyUrl } from "../printed-party";
import { albumPrintSetting } from "../memories/print-setting";
import { invitationNeedsArtworkConfirmation } from "./artwork-policy";
import { loadFacilityInvitationView } from "./load-invitation";
import { mayGenerate, protectedDesign, generationState } from "./quick";
import { invitationRevision } from "./admin-save";

export async function quickView(id: string) {
  const db = createServiceRoleClient();
  const { data: b } = await db
    .from("facility_bookings")
    .select(
      "status,start_time,child_name,child_gender,party_theme,invitation_quantity,invitation,readable_date,readable_time",
    )
    .eq("id", id)
    .single()
    .throwOnError();
  const { data: job } = await db
    .from("invitation_jobs")
    .select("state,request_id")
    .eq("booking_id", id)
    .maybeSingle()
    .throwOnError();
  const saved = b.invitation;
  const theme = b.party_theme?.trim() || "";
  const info = {
    theme,
    gender: b.child_gender || "",
    quantity: b.invitation_quantity || 4,
    revision: invitationRevision(b),
    canGenerate: false,
    needsTheme: false,
    busy: false,
    automatic: !!saved?.autoArtwork && !protectedDesign(saved),
  };
  if (!["approved", "confirmed"].includes(b.status))
    return { ...info, message: "Waiting for confirmation" };
  if (saved?.creationPreference === "office_generic")
    return { ...info, message: "Generic office invitations requested" };
  if (!b.child_name?.trim() || !b.readable_date || !b.readable_time)
    return { ...info, message: "Missing child’s name, date or time" };
  const eligible = mayGenerate(saved);
  const base = { ...info, ...generationState(saved, theme, job?.state) };
  if (base.busy && base.needsTheme)
    return { ...base, message: "Waiting for theme check…" };
  if (base.needsTheme)
    return { ...base, message: "Enter a party theme to generate invitations" };
  if (base.busy) return { ...base, message: "Generating invitation…" };
  if (!saved?.confirmedTheme && !saved?.approvedPrint && eligible)
    return {
      ...base,
      message:
        job?.state === "review" ? "Artwork needs review" : "No invitation yet",
    };
  const view = await loadFacilityInvitationView(id).catch(() => null);
  if (
    !view ||
    view.releaseErrors?.length ||
    invitationNeedsArtworkConfirmation(view.snapshot) ||
    (saved?.approvedPrint && !view.snapshot.approvedPrint)
  )
    return { ...base, message: "Check invitation in designer" };
  const album = await albumPrintSetting(id);
  return {
    ...base,
    message:
      job?.state === "review" && eligible
        ? "Kept previous design · check artwork"
        : info.automatic
          ? "Generated · Ready to print"
          : "Ready to print",
    view,
    album,
    guestUrl: printedPartyUrl(id, view.childName),
  };
}
export type QuickInfo = Awaited<ReturnType<typeof quickView>>;
