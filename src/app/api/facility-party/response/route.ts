import { createHash } from "node:crypto";
import { privateJson, validateOwnerPost } from "@/lib/security/request-guard";
import { createServiceRoleClient } from "@/lib/supabase/admin";
import { rateLimit } from "@/lib/rate-limit";
import {
  answerSchema,
  keyFor,
  asMember,
} from "@/lib/facility-parties/household";
import { household } from "@/lib/facility-parties/household-store";
import { loadFacilityPartyGuests } from "@/lib/facility-parties/check-in-service";
import { isUuid } from "@/lib/facility-parties/check-in";

async function handle(req: Request, write: boolean) {
  const limited = rateLimit(req, {
    scope: "party-family-" + req.method,
    limit: write ? 30 : 120,
    windowMs: 3600000,
  });
  if (limited) return limited;
  const id = new URL(req.url).searchParams.get("booking") ?? "";
  if (!isUuid(id)) return privateJson({ error: "Invalid party." }, 400);
  const device = household(req, id),
    db = createServiceRoleClient();
  const booking = await db
    .from("facility_bookings")
    .select("id")
    .eq("id", id)
    .in("status", ["confirmed", "approved"])
    .gte("end_time", new Date().toISOString())
    .maybeSingle();
  if (booking.error) throw Error();
  if (!booking.data)
    return privateJson({ error: "This party is not accepting replies." }, 409);
  if (!write) {
    const { data, error } = await db
      .from("facility_party_responses")
      .select("decision,people,birthday_message,dietary_notes")
      .eq("booking_id", id)
      .eq("owner_hash", device.owner)
      .maybeSingle();
    if (error) throw Error();
    if (data) return privateJson({ answer: answerSchema.strip().parse(data) });
    const links = await db
      .from("facility_party_guests")
      .select("guest_id:id")
      .eq("booking_id", id)
      .eq("response_owner_hash", device.owner);
    if (links.error) throw Error();
    const people = links.data.length
      ? (await loadFacilityPartyGuests(id))
          .filter((g) => links.data.some((l) => l.guest_id === g.id))
          .map(asMember)
      : [];
    return device.save(
      privateJson({
        answer: people.length
          ? {
              decision: "attending",
              people,
              birthday_message: "",
              dietary_notes: "",
            }
          : null,
      }),
    );
  }
  const parsed = answerSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success)
    return privateJson(
      { error: "Enter a distinct first and last name for each guest." },
      400,
    );
  const answer = parsed.data;
  if (answer.decision !== "attending") answer.dietary_notes = "";
  if (answer.decision === "cancelled") answer.birthday_message = "";
  const family_hash = createHash("sha256")
    .update(JSON.stringify(answer.people.map(keyFor).sort()))
    .digest("hex");
  const { error } = await db
    .from("facility_party_responses")
    .upsert(
      {
        ...answer,
        booking_id: id,
        owner_hash: device.owner,
        family_hash,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "booking_id,owner_hash" },
    );
  if (error?.code === "23505")
    return privateJson(
      {
        error: "This family already replied. Use the original device to edit.",
      },
      409,
    );
  if (error) throw Error();
  return device.save(privateJson({ answer }));
}
const failure = () =>
  privateJson(
    { error: "Could not reach the guest list. Please try again." },
    503,
  );
export async function GET(req: Request) {
  return handle(req, false).catch(failure);
}
export async function POST(req: Request) {
  if (Number(req.headers.get("content-length")) > 12000)
    return privateJson({ error: "Reply too long." }, 413);
  return validateOwnerPost(req) ?? handle(req, true).catch(failure);
}
