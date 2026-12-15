import { mobile, smsReady, sendText } from "./signalwire";
import { createServiceRoleClient } from "@/lib/supabase/admin";
import { businessDayYmdFromInstant } from "@/lib/open-play/business-day";
import { resolveEmailSiteUrl } from "@/lib/site-url";
import { buildHostGuestListUrl } from "../host-guest-list";
import { buildFacilityPartyCheckInUrl } from "../check-in";
import { loadFacilityPartyGuests } from "../check-in-service";
import { partyRoster } from "../household-store";
import { keyFor, asMember, type Member } from "../household";
import { recordInvitationEvent } from "@/lib/agent-manager/invitation-run";
import { due, preferences, copy, type Audience, type Schedule } from "./rules";
import { email, sign } from "./delivery";

type Party = Schedule & { id: string; email: string; phone?: string };
type Sub = {
  id: string;
  audience: string;
  owner_hash: string;
  channel: string;
  recipient: string;
  preferences: unknown;
  consent_at: string;
};
export async function schedulePartyReminders(
  now: Date,
  dry: boolean,
  deliver = email,
) {
  const db = createServiceRoleClient();
  const today = businessDayYmdFromInstant(now);
  const dates = [7, 3, 1, 0, -1].map((n) =>
    new Date(Date.parse(today) + n * 86400000).toISOString().slice(0, 10),
  );
  const rows = await db
    .from("facility_bookings")
    .select(
      "id,status,start_time,end_time,readable_date,readable_time,email,phone",
    )
    .in("status", ["confirmed", "approved"])
    .in("readable_date", dates);
  if (rows.error) throw Error("Booking lookup failed");
  const counts = { due: 0, sent: 0, failed: 0, duplicate: 0, skipped: 0 };
  for (const party of rows.data as Party[]) {
    const subs = await db
      .from("facility_party_subscriptions")
      .select("id,audience,owner_hash,channel,recipient,preferences,consent_at")
      .eq("booking_id", party.id)
      .in("channel", ["email", "sms"])
      .is("disabled_at", null);
    if (subs.error) throw Error("Consent lookup failed");
    if (!subs.data.length) continue;
    const guests = await loadFacilityPartyGuests(party.id);
    const roster = await partyRoster(party.id, guests);
    const replies = await db
      .from("facility_party_responses")
      .select("owner_hash,decision,people")
      .eq("booking_id", party.id);
    const owners = await db
      .from("facility_party_guests")
      .select("id,response_owner_hash")
      .eq("booking_id", party.id);
    if (replies.error || owners.error) throw Error("RSVP lookup failed");
    for (const sub of subs.data as Sub[]) {
      const host = sub.audience === "host";
      const sms = sub.channel === "sms";
      const hostContact = (row: { email: string; phone?: string }) =>
        sms ? mobile(row.phone) : row.email?.trim().toLowerCase();
      if (host && hostContact(party) !== sub.recipient) continue;
      const reply = replies.data.find((r) => r.owner_hash === sub.owner_hash);
      const mine = roster.confirmed.filter((g) =>
        owners.data.some(
          (o) => o.id === g.id && o.response_owner_hash === sub.owner_hash,
        ),
      );
      const valid = (g: (typeof guests)[number]) =>
        g.waiverExpiresOn > party.readable_date;
      const audience: Audience = {
        host,
        count: roster.confirmed.length + roster.pending.length,
        decision: reply?.decision ?? (mine.length ? "attending" : undefined),
        attended: mine.some((g) => !!g.checkedInAt),
        needsWaiver: host
          ? !!roster.pending.length || roster.confirmed.some((g) => !valid(g))
          : ((reply?.people as Member[] | undefined)?.some(
              (p) =>
                !mine.some(
                  (g) => keyFor(asMember(g)) === keyFor(p) && valid(g),
                ),
            ) ?? mine.some((g) => !valid(g))),
      };
      const event = due(
        party,
        preferences.parse(sub.preferences),
        audience,
        now,
      );
      if (!event) continue;
      counts.due++;
      if (dry) continue;
      if (sms && !(await smsReady())) {
        counts.skipped++;
        continue;
      }
      const key = sign([sub.id, event, party.start_time].join("/"));
      const log = () => db.from("facility_party_deliveries");
      const claim = await log().insert({
        delivery_key: key,
        booking_id: party.id,
        subscription_id: sub.id,
        event,
        channel: sms ? "sms" : "email",
        status: "sending",
      });
      if (claim.error?.code === "23505") {
        counts.duplicate++;
        continue;
      }
      if (claim.error) throw Error("Delivery reservation failed");
      let sid: string | undefined;
      let status: "skipped" | "failed" | "sent" = "skipped";
      try {
        const active = await db
          .from("facility_party_subscriptions")
          .select("id")
          .eq("id", sub.id)
          .eq("consent_at", sub.consent_at)
          .is("disabled_at", null)
          .maybeSingle();
        const current = await db
          .from("facility_bookings")
          .select("email,phone")
          .eq("id", party.id)
          .eq("start_time", party.start_time)
          .eq("end_time", party.end_time)
          .eq("readable_date", party.readable_date)
          .eq("readable_time", party.readable_time)
          .in("status", ["approved", "confirmed"])
          .maybeSingle();
        if (active.error || current.error) throw Error();
        // Family changes made after the batch lookup must cancel stale mail.
        let unchanged = true;
        if (!host) {
          const latest = await db
            .from("facility_party_responses")
            .select("decision,people")
            .eq("booking_id", party.id)
            .eq("owner_hash", sub.owner_hash)
            .limit(1);
          if (latest.error) throw Error();
          const currentReply = latest.data[0];
          unchanged =
            currentReply?.decision === reply?.decision &&
            JSON.stringify(currentReply?.people) ===
              JSON.stringify(reply?.people);
        }
        if (
          unchanged &&
          active.data &&
          current.data &&
          (!host || hostContact(current.data) === sub.recipient)
        ) {
          const site = resolveEmailSiteUrl();
          const link = host
            ? buildHostGuestListUrl(site, party.id)
            : buildFacilityPartyCheckInUrl({
                siteUrl: site,
                bookingId: party.id,
                partyDate: party.readable_date,
              });
          if (sms) {
            const text = [
              "Jumping Jax",
              copy(event, party, audience)
                .replace(/·/g, "-")
                .replace(/[’]/g, "'"),
              host
                ? "Private host dashboard (keep private) " + link
                : event === "thanks"
                  ? ""
                  : link,
              "Reply STOP to opt out.",
            ]
              .filter(Boolean)
              .join("\n");
            sid = await sendText(sub.recipient, text);
          } else {
            const stop = new URL("/facility-parties/reminder-settings", site);
            stop.searchParams.set("id", sub.id);
            stop.searchParams.set("proof", sign("stop:" + sub.id));
            const body = [
              copy(event, party, audience),
              host
                ? "Private host dashboard (keep this link private)\n" + link
                : event === "thanks"
                  ? ""
                  : "RSVP, waivers and arrival\n" + link,
              "Turn off these reminders\n" + stop,
            ]
              .filter(Boolean)
              .join("\n\n");
            await deliver(
              sub.recipient,
              event === "thanks"
                ? "Thank you from Jumping Jax"
                : "Jumping Jax party reminder · " + party.readable_date,
              body,
              "party-" + key,
            );
          }
          status = "sent";
        }
      } catch {
        status = "failed";
        await recordInvitationEvent("failed", {
          stage: "booking",
          category: "reminder_delivery",
        });
      }
      counts[status]++;
      const result = await log()
        .update({
          status,
          signalwire_sid: sid,
          reason:
            status === "failed"
              ? sms
                ? "Check SignalWire delivery"
                : "Check email delivery"
              : status === "skipped"
                ? "Booking, RSVP or preferences changed"
                : null,
        })
        .eq("delivery_key", key);
      if (result.error) throw Error("Unable to record delivery");
    }
  }
  return counts;
}
