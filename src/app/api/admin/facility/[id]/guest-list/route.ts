import { scheduleHealth } from "@/lib/facility-parties/reminders/monitor";
import { createServiceRoleClient } from "@/lib/supabase/admin";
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
    const [roster, deliveryAlerts, reminderHealth] = await Promise.all([
      loadFacilityPartyGuests(id).then((guests) => partyRoster(id, guests)),
      reminderAlerts(id).catch(() => null),
      scheduleHealth().catch(() => null),
    ]);
    return privateJson({ ...roster, deliveryAlerts, reminderHealth });
  } catch {
    return privateJson({ error: "Guest list is unavailable." }, 503);
  }
}

// Failure information is staff-only. Keep the roster available during a mail outage.
async function reminderAlerts(id: string) {
  const cutoff = new Date(Date.now() - 15 * 60 * 1000).toISOString();
  const { count, error } = await createServiceRoleClient()
    .from("facility_party_deliveries")
    .select("delivery_key", { count: "exact", head: true })
    .eq("booking_id", id)
    .or("status.eq.failed,and(status.eq.sending,created_at.lt." + cutoff + ")");
  return error ? null : count;
}
