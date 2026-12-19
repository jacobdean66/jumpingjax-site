import { z } from "zod";
import type { FacilityPartyGuest } from "./check-in";
const name = z
  .string()
  .trim()
  .min(1)
  .max(50)
  .regex(/^[\p{L}\p{M} .’'-]+$/u);
const person = z
  .object({ first: name, last: name, role: z.enum(["adult", "child"]) })
  .strict();
export type Member = z.infer<typeof person>;
export const keyFor = (p: Member) =>
  [p.first, p.last, p.role]
    .map((s) => s.normalize("NFKC").toLowerCase().replace(/\s+/g, " "))
    .join("|");
export const answerSchema = z
  .object({
    decision: z.enum(["attending", "maybe", "declined", "cancelled"]),
    people: z
      .array(person)
      .min(1)
      .max(20)
      .refine((a) => new Set(a.map(keyFor)).size === a.length),
    birthday_message: z.string().trim().max(320),
    dietary_notes: z.string().trim().max(500),
  })
  .strict();
export type Answer = z.infer<typeof answerSchema>;
export type Reply = Answer & { id: string; owner_hash: string };
export type Link = { guest_id: string; owner_hash: string };
export const asMember = (g: FacilityPartyGuest): Member => ({
  first: g.firstName,
  last: g.lastName,
  role: g.role === "child" ? "child" : "adult",
});
export function roster(
  guests: FacilityPartyGuest[],
  replies: Reply[],
  links: Link[],
) {
  const byOwner = new Map(replies.map((r) => [r.owner_hash, r]));
  const linked = new Map(links.map((l) => [l.guest_id, l.owner_hash]));
  const confirmed = guests.filter((g) => {
    if (g.checkedInAt) return true;
    const reply = byOwner.get(linked.get(g.id) ?? "");
    return (
      !reply ||
      (reply.decision === "attending" &&
        reply.people.some((p) => keyFor(p) === keyFor(asMember(g))))
    );
  });
  const known = new Set(confirmed.map((g) => keyFor(asMember(g))));
  const pending: { id: string; person: Member }[] = [];
  for (const r of replies)
    if (r.decision === "attending")
      r.people.forEach((person, i) => {
        const k = keyFor(person);
        if (!known.has(k)) {
          pending.push({ id: r.id + "-" + i, person });
          known.add(k);
        }
      });
  const notes = replies
    .filter((r) => r.decision !== "cancelled")
    .map((r) => ({
      decision: r.decision,
      names: r.people.map((p) => p.first + " " + p.last[0] + ".").join(", "),
      message: r.birthday_message,
      dietary: r.decision === "attending" ? r.dietary_notes : "",
    }));
  return { confirmed, pending, notes };
}
