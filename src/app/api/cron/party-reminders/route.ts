import { partyJobsEnabled } from "@/lib/deployment-runtime";
import { checkTextReceipts } from "@/lib/facility-parties/reminders/signalwire";
import { createServiceRoleClient } from "@/lib/supabase/admin";
import { recordSchedule } from "@/lib/facility-parties/reminders/monitor";
import { privateJson } from "@/lib/security/request-guard";
import { schedulePartyReminders } from "@/lib/facility-parties/reminders/scheduler";
import { recordInvitationEvent } from "@/lib/agent-manager/invitation-run";
export const maxDuration = 120;
export async function GET(req: Request) {
  if (
    !process.env.CRON_SECRET ||
    req.headers.get("authorization") !== "Bearer " + process.env.CRON_SECRET
  )
    return privateJson({ error: "Unauthorized." }, 401);
  const dry =
    new URL(req.url).searchParams.get("dryRun") === "1" ||
    !partyJobsEnabled();
  try {
    const counts = await schedulePartyReminders(new Date(), dry);
    if (!dry) {
      await checkTextReceipts(createServiceRoleClient());
      await recordSchedule(counts);
    }
    return privateJson({ dry, ...counts });
  } catch {
    await recordInvitationEvent("failed", {
      stage: "booking",
      category: "party_reminder_scheduler",
    });
    return privateJson({ error: "Check party reminder delivery logs." }, 503);
  }
}
