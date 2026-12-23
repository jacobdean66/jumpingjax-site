import { partyJobsEnabled } from "@/lib/deployment-runtime";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { recordInvitationEvent } from "@/lib/agent-manager/invitation-run";

export function mobile(input?: string | null) {
  const digits = input
    ?.trim()
    .replace(/[\s().-]/g, "")
    .replace(/^\+?1/, "");
  return digits && /^[2-9]\d{2}[2-9]\d{6}$/.test(digits) ? "+1" + digits : null;
}

function config() {
  const {
    SIGNALWIRE_SPACE,
    SIGNALWIRE_API_TOKEN: token,
    SIGNALWIRE_PROJECT_ID: project,
    SIGNALWIRE_FROM,
    SIGNALWIRE_CAMPAIGN_ID: campaign,
    SIGNALWIRE_SMS_ENABLED,
  } = process.env;
  const space = SIGNALWIRE_SPACE?.trim()
    .toLowerCase()
    .replace(/^https:\/\//, "")
    .replace(/\/$/, "");
  const from = mobile(SIGNALWIRE_FROM);
  if (
    !partyJobsEnabled() ||
    SIGNALWIRE_SMS_ENABLED !== "true" ||
    !space ||
    !/^[a-z0-9][a-z0-9-]{0,62}\.signalwire\.com$/.test(space) ||
    !campaign ||
    !z.string().uuid().safeParse(campaign).success ||
    !project ||
    !z.string().uuid().safeParse(project).success ||
    !token?.trim() ||
    !from
  )
    return null;
  return {
    from,
    campaign,
    base: "https://" + space + "/api/laml/2010-04-01/Accounts/" + project,
    authorization:
      "Basic " + Buffer.from(project + ":" + token).toString("base64"),
  };
}

type Config = NonNullable<ReturnType<typeof config>>;
async function api(c: Config, path: string, body?: URLSearchParams) {
  const base = path.startsWith("/api/relay/") ? new URL(c.base).origin : c.base;
  const res = await fetch(base + path, {
    method: body ? "POST" : "GET",
    headers: { authorization: c.authorization },
    body,
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(6000),
  });
  if (!res.ok) throw Error("SignalWire request failed");
  return await res.json();
}
let cached: { config: Config; until: number; ready: boolean } | undefined;
export async function smsReady() {
  const c = config();
  if (!c) return false;
  if (
    cached &&
    cached.until > Date.now() &&
    cached.config.base === c.base &&
    cached.config.from === c.from &&
    cached.config.campaign === c.campaign &&
    cached.config.authorization === c.authorization
  )
    return cached.ready;
  try {
    const data = await api(
      c,
      "/IncomingPhoneNumbers?" + new URLSearchParams({ PhoneNumber: c.from }),
    );
    const assignments = await api(
      c,
      "/api/relay/rest/registry/beta/campaigns/" +
        c.campaign +
        "/numbers?filter_state=complete",
    );
    const ready =
      Array.isArray(assignments.data) &&
      assignments.data.some(
        (a: {
          state: string;
          campaign_id: string;
          phone_number?: { number: string };
        }) =>
          a.state === "complete" &&
          a.campaign_id === c.campaign &&
          a.phone_number?.number === c.from,
      ) &&
      Array.isArray(data.incoming_phone_numbers) &&
      data.incoming_phone_numbers.some(
        (n: { phone_number: string; capabilities?: { sms: boolean } }) =>
          n.phone_number === c.from && n.capabilities?.sms === true,
      );
    cached = { config: c, ready, until: Date.now() + 300000 };
    return ready;
  } catch {
    cached = { config: c, ready: false, until: Date.now() + 60000 };
    return false;
  }
}
const failures = ["failed", "undelivered", "canceled", "cancelled"];
export async function sendText(to: string, text: string) {
  const c = config();
  if (!c || !to || mobile(to) !== to || to === c.from || !(await smsReady()))
    throw Error("Text service unavailable");
  const result = await api(
    c,
    "/Messages",
    new URLSearchParams({ From: c.from, To: to, Body: text }),
  );
  if (
    !z.string().uuid().safeParse(result.sid).success ||
    failures.includes(result.status)
  )
    throw Error("Text failed");
  return String(result.sid);
}

// Poll receipts without changing any inbound phone or voice routing.
export async function checkTextReceipts(db: SupabaseClient) {
  const c = config();
  if (!c) return;
  const log = () => db.from("facility_party_deliveries");
  const rows = await log()
    .select("delivery_key,signalwire_sid,created_at")
    .eq("channel", "sms")
    .eq("status", "sent")
    .not("signalwire_sid", "is", null)
    .is("receipt", null)
    .order("receipt_checked_at", { nullsFirst: true })
    .limit(20);
  if (rows.error) throw Error("Cannot check SMS receipts");
  for (let offset = 0; offset < rows.data.length; offset += 5)
    await Promise.all(
      rows.data.slice(offset, offset + 5).map(async (row) => {
        let status = "";
        try {
          const data = await api(
            c,
            "/Messages/" + encodeURIComponent(row.signalwire_sid),
          );
          if (data.sid === row.signalwire_sid) status = data.status;
        } catch {
          /* Recheck on the next run. */
        }
        const failed = failures.includes(status);
        const receipt = failed
          ? "failed"
          : status === "delivered"
            ? "delivered"
            : Date.now() - Date.parse(row.created_at) > 48 * 3600000
              ? "unknown"
              : null;
        const updated = await log()
          .update({
            receipt_checked_at: new Date().toISOString(),
            receipt,
            ...(failed
              ? { status: "failed", reason: "SignalWire reported non-delivery" }
              : {}),
          })
          .eq("delivery_key", row.delivery_key)
          .is("receipt", null);
        if (updated.error) throw Error("Cannot record text receipt");
        if (failed)
          await recordInvitationEvent("failed", {
            stage: "booking",
            category: "reminder_delivery",
          });
      }),
    );
}
