import { createServiceRoleClient } from "@/lib/supabase/admin";
import type { schedulePartyReminders } from "./scheduler";

const event = "invitation.reminders_completed";
type Counts = Awaited<ReturnType<typeof schedulePartyReminders>>;

// Record aggregate production activity only. A preview or dry run must not clear an alert.
export async function recordSchedule(counts: Counts) {
  const db = createServiceRoleClient();
  const agent = await db
    .from("agents")
    .select("id")
    .eq("key", "party-invitation")
    .single();
  if (agent.error || !agent.data) throw Error("Invitation Agent unavailable");
  const { error } = await db.from("agent_events").insert({
    agent_id: agent.data.id,
    event_type: event,
    summary:
      "Party reminder check completed. " +
      counts.sent +
      " accepted by provider, " +
      counts.failed +
      " failed.",
    metadata: {
      due: counts.due,
      sent: counts.sent,
      failed: counts.failed,
      duplicate: counts.duplicate,
      skipped: counts.skipped,
    },
  });
  if (error) throw Error("Unable to record reminder check");
}

export async function scheduleHealth(now = Date.now()) {
  const { data, error } = await createServiceRoleClient()
    .from("agent_events")
    .select("created_at")
    .eq("event_type", event)
    .gte("created_at", new Date(now - 86400000).toISOString())
    .order("created_at", { ascending: false })
    .limit(1);
  if (error) throw Error("Cannot verify scheduler");
  const last: string | null = data[0]?.created_at ?? null;
  return { last, overdue: !last || now - Date.parse(last) > 32 * 60000 };
}
