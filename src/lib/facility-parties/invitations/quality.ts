import { z } from "zod";
import { warnings, starter, type Project } from "./studio";
import { FACILITY_INVITATION_VENUE as venue } from "./snapshot";
import type { PartyInvitationCardProps as Card } from "@/components/facility-parties/PartyInvitationCard";

export const observations = z.object({
  text: z.string().max(8000),
  clipped: z.boolean(),
  overlap: z.boolean(),
  margin: z.number().finite(),
  small: z.boolean(),
  contrast: z.number().nullable(),
  resolution: z.number().nullable(),
  art: z.boolean(),
  qr: z.boolean(),
});
export type Observations = z.infer<typeof observations>;
export const visionSchema = z.object({
  spelling: z.string().max(360),
  readability: z.string().max(360),
  characters: z.string().max(360),
  themes: z.string().max(400),
  hiddenAge: z.string().max(300),
  originality: z.string().max(400),
  issues: z.array(z.string().max(220)).max(8),
  ideas: z.array(z.string().min(8).max(300)).length(5),
});
export type Vision = z.infer<typeof visionSchema>;
export type Facts = Pick<
  Card,
  "childName" | "childAge" | "customerPhone" | "dateLabel" | "timeLabel"
>;
const normalized = (value: string) =>
  value.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
export function facts(card: Card, original: Facts) {
  const problems: string[] = [];
  for (const k of [
    "dateLabel",
    "timeLabel",
    "childName",
    "childAge",
  ] as const) {
    const labels = {
      dateLabel: "Date",
      timeLabel: "Time",
      childName: "Name",
      childAge: "Age",
    };
    if (!card[k] && k !== "childAge") problems.push(labels[k] + " is missing.");
    else if (original[k] && normalized(original[k]) !== normalized(card[k]))
      problems.push(labels[k] + " differs from the reservation.");
  }
  const d = card.snapshot.details;
  if (d?.address && normalized(d.address) !== normalized(venue.address))
    problems.push("Address differs from the facility.");
  if (d?.venueName && normalized(d.venueName) !== normalized(venue.name))
    problems.push("Venue differs from the facility.");
  if (d?.venuePhone && normalized(d.venuePhone) !== normalized(venue.phone))
    problems.push("Venue phone differs from the facility.");
  return problems;
}
export function inspect(
  card: Card,
  original: Facts,
  o: Observations,
  vision?: Vision,
) {
  const errors = facts(card, original),
    notes: string[] = [],
    passed: string[] = [];
  const text = normalized(o.text);
  if (!o.qr) errors.push("QR could not be decoded to this party.");
  else passed.push("QR decoded to this reservation’s guest link.");
  if (!o.art) errors.push("Main picture missing or failed to load.");
  if (!card.snapshot.approvedPrint) {
    for (const [field, value] of Object.entries({
      name: card.childName,
      date: card.dateLabel,
      time: card.timeLabel,
      venue: venue.name,
      address: venue.address,
      contact: card.customerPhone,
    })) {
      if (value && !text.includes(normalized(value)))
        errors.push("Missing or incorrect " + field + " on the card.");
    }
    const explicitAge = o.text.match(/\b(?:turning|turns|age)\s*(\d+)\b/i)?.[1];
    if (
      explicitAge &&
      /^\d+$/.test(card.childAge) &&
      Number(explicitAge) !== Number(card.childAge)
    )
      errors.push("Printed age differs from the reservation.");
    else if (
      card.childAge &&
      !o.text.match(/\d+/g)?.includes(card.childAge) &&
      !text.includes(normalized("turning " + card.childAge))
    )
      errors.push("Check the printed age.");
  } else notes.push("Flattened artwork requires a manual text comparison.");
  if (
    card.customerPhone &&
    original.customerPhone &&
    normalized(card.customerPhone) !== normalized(original.customerPhone)
  )
    notes.push("Confirm the alternate RSVP contact.");
  if (!card.customerPhone) notes.push("No party contact printed.");
  if (o.clipped || o.margin < -0.005)
    errors.push("Text is clipped at the print edge.");
  else if (o.margin < 0.02) notes.push("Move text farther from the trim line.");
  if (o.overlap) errors.push("Text or QR areas overlap.");
  if (o.small) notes.push("Enlarge the smallest text.");
  if (o.contrast !== null && o.contrast < 3)
    notes.push("Increase text contrast.");
  if (o.resolution !== null && o.resolution < 150)
    notes.push("Use a higher resolution picture.");
  if (!errors.length)
    passed.push("No critical issues detected in the measured checks.");
  const ideas = [
    ...new Set([
      ...errors,
      ...notes,
      ...(vision?.ideas ?? []),
      "Frame the main subject with more open space.",
      "Use a strong accent for the guest of honor.",
      "Make the date and time a single visual group.",
      "Test the QR on a printed copy.",
      "Match the heading color to the artwork.",
    ]),
  ].slice(0, 5);
  const score = Math.max(
    0,
    100 -
      35 * errors.length -
      4 * notes.length -
      (vision ? Math.min(20, vision.issues.length * 4) : 15) -
      (o.contrast === null ? 4 : 0) -
      (o.resolution === null ? 4 : 0),
  );
  return {
    score,
    errors,
    notes,
    passed,
    ideas,
    vision,
    contrast: o.contrast,
    resolution: o.resolution,
    margin: o.margin,
  };
}
export type Report = ReturnType<typeof inspect>;
export function repair(p?: Project) {
  if (!p) return undefined;
  if (warnings(p).length) return starter();
  const fixed = starter();
  return {
    ...fixed,
    layers: fixed.layers.map((layer) =>
      layer.kind === "photo"
        ? { ...layer, src: p.layers.find((l) => l.kind === "photo")?.src }
        : layer,
    ),
  };
}
