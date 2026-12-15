import { z } from "zod";
import { businessDayYmdFromInstant } from "@/lib/open-play/business-day";
export const reminders = {
  week: "One week before",
  reply: "RSVP · three days before",
  waiver: "Waivers · day before",
  morning: "Directions · party morning",
  thanks: "Thank-you · following day",
};
export type EventKey = keyof typeof reminders;
export const preferences = z
  .object({
    events: z
      .array(z.enum(["week", "reply", "waiver", "morning", "thanks"]))
      .min(1)
      .max(5),
    hour: z.number().int().min(7).max(18),
  })
  .strict();
export type Prefs = z.infer<typeof preferences>;
export type Schedule = {
  status: string;
  start_time: string;
  end_time: string;
  readable_date: string;
  readable_time: string;
};
export type Audience = {
  host: boolean;
  decision?: string;
  needsWaiver: boolean;
  attended: boolean;
  count: number;
};
export function due(
  party: Schedule,
  prefs: Prefs,
  a: Audience,
  now: Date,
): EventKey | null {
  if (
    !["approved", "confirmed"].includes(party.status) ||
    (!a.host && ["declined", "cancelled"].includes(a.decision ?? ""))
  )
    return null;
  const day = businessDayYmdFromInstant(now);
  const hour = Number(
    new Intl.DateTimeFormat("en-US", {
      timeZone: "America/New_York",
      hour: "numeric",
      hourCycle: "h23",
    }).format(now),
  );
  if (hour >= 20) return null;
  const days = (Date.parse(party.readable_date) - Date.parse(day)) / 86400000;
  const event =
    days === 7
      ? "week"
      : days === 3
        ? "reply"
        : days === 1
          ? "waiver"
          : days === 0
            ? "morning"
            : days === -1
              ? "thanks"
              : null;
  if (
    !event ||
    !prefs.events.includes(event) ||
    hour < (event === "morning" ? Math.min(8, prefs.hour) : prefs.hour)
  )
    return null;
  if (event === "thanks")
    return Date.parse(party.end_time) < now.getTime() && (a.attended || a.host)
      ? event
      : null;
  if (!(now.getTime() < Date.parse(party.start_time))) return null;
  if (event === "reply" && !a.host && a.decision === "attending") return null;
  if (event === "waiver" && !a.needsWaiver) return null;
  if (!a.host && event !== "reply" && a.decision !== "attending") return null;
  return event;
}
export function copy(event: EventKey, party: Schedule, a: Audience) {
  const topic = {
    week: "Your Jumping Jax party is one week away!",
    reply: a.host
      ? "Check your guest list and follow up with anyone who hasn’t replied."
      : "Will you be joining us? Please update your RSVP.",
    waiver: a.host
      ? "Some guests still need a valid waiver. Remind them to use the invitation link."
      : "Please complete or renew any outstanding waivers before tomorrow’s party.",
    morning:
      "Today’s the day! Find us at 559 Beaudrot Rd, Greenwood, SC. Use the party QR to check in when you arrive. https://www.google.com/maps/dir/?api=1&destination=559+Beaudrot+Rd+Greenwood+SC",
    thanks: a.host
      ? "Thank you for celebrating with Jumping Jax! We hope your family had a wonderful time."
      : "Thank you for joining the celebration at Jumping Jax!",
  }[event];
  return [
    topic,
    party.readable_date + " · " + party.readable_time,
    a.host && event !== "thanks" ? a.count + " on the guest list." : "",
    event === "morning" && a.needsWaiver ? "Allow time for waivers." : "",
  ]
    .filter(Boolean)
    .join("\n");
}
