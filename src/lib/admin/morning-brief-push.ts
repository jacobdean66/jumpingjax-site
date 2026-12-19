import { createHash } from "node:crypto";
import webpush from "web-push";
import { listPushSubscriptions, removePushSubscription } from "@/lib/admin/morning-brief-push-store";
import { runScheduledOperation } from "@/lib/scheduler/operation";

export async function sendMorningBriefPush() {
  const publicKey = process.env.WEB_PUSH_VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.WEB_PUSH_VAPID_PRIVATE_KEY?.trim();
  const subject = process.env.WEB_PUSH_VAPID_SUBJECT?.trim() || "mailto:admin@jumpingjaxllc.com";
  if (!publicKey || !privateKey) throw new Error("Web Push VAPID keys are not configured.");
  webpush.setVapidDetails(subject, publicKey, privateKey);
  const subscriptions = await listPushSubscriptions();
  let sent = 0;
  let removed = 0;
  let skipped = 0;
  let uncertain = 0;
  for (const subscription of subscriptions) {
    const resource = createHash("sha256").update(subscription.endpoint).digest("hex");
    try {
      let attemptedHere = false;
      let deliveredHere = false;
      const outcome = await runScheduledOperation("morning-brief", resource, async start => {
        attemptedHere = true;
        // Construct payload before the durable transport fence. No endpoint or
        // subscription credentials are persisted in the claim ledger.
        const payload = JSON.stringify({
          title: "Jumping Jax Morning Brief",
          body: "Today's focus is ready. Tap to review the items that need attention.",
          url: "/admin",
        });
        const target = { endpoint: subscription.endpoint, keys: subscription.keys };
        // Web Push performs local endpoint/key/VAPID validation while building a
        // request. Run that pure step before the fence so repair can retry safely.
        webpush.generateRequestDetails(target, payload, { timeout: 15_000 });
        await start();
        try {
          await webpush.sendNotification(target, payload, { timeout: 15_000 });
          deliveredHere = true;
          return { sent: true, removed: false };
        } catch (error) {
          const statusCode = typeof error === "object" && error && "statusCode" in error ? Number(error.statusCode) : 0;
          if (statusCode !== 404 && statusCode !== 410) throw error;
          await removePushSubscription(subscription.endpoint);
          removed += 1;
          return { sent: false, removed: true };
        }
      });
      if (!attemptedHere && outcome.state === "completed") skipped += 1;
      else if (outcome.state !== "completed") uncertain += 1;
      else if (deliveredHere) sent += 1;
    } catch {
      // Includes an accepted request whose acknowledgement/completion was lost.
      // A later cron may continue other recipients, but cannot resend this slot.
      uncertain += 1;
    }
  }
  return { ok: uncertain === 0, sent, removed, skipped, uncertain };
}
