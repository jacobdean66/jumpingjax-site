import { verifyAdminAccess } from "@/lib/admin/session";
import { privateJson } from "@/lib/security/request-guard";
import { loadFacilityPartyGuests } from "@/lib/facility-parties/check-in-service";
import { isUuid } from "@/lib/facility-parties/check-in";
import { partyRoster } from "@/lib/facility-parties/household-store";
export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!(await verifyAdminAccess()).ok)
    return privateJson({ error: "Please sign in." }, 401);
  const { id } = await params;
  if (!isUuid(id)) return privateJson({ error: "Invalid booking." }, 400);
  try {
    return privateJson(
      await partyRoster(id, await loadFacilityPartyGuests(id)),
    );
  } catch {
    return privateJson({ error: "Guest list is unavailable." }, 503);
  }
}
