import { createHash, randomBytes } from "node:crypto";
import { NextRequest, type NextResponse } from "next/server";
import { createServiceRoleClient } from "@/lib/supabase/admin";
import { type FacilityPartyGuest } from "./check-in";
import { type Reply, type Link, roster } from "./household";

export function household(req: Request, id: string) {
  const key = "jax-household-" + id;
  const stored = new NextRequest(req.url, {headers:req.headers}).cookies.get(key)?.value;
  const secret =
    stored && /^[a-f0-9]{64}$/.test(stored)
      ? stored
      : randomBytes(32).toString("hex");
  const owner = createHash("sha256")
    .update(id + ":" + secret)
    .digest("hex");
  return {
    owner,
    save(response: NextResponse) {
      response.cookies.set(key, secret, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: 180 * 86400,
      });
      return response;
    },
  };
}
export async function partyRoster(id: string, guests: FacilityPartyGuest[]) {
  const db = createServiceRoleClient();
  const [responses, links] = await Promise.all([
    db
      .from("facility_party_responses")
      .select("id,owner_hash,people,decision,birthday_message,dietary_notes")
      .eq("booking_id", id),
    db
      .from("facility_party_guests")
      .select("guest_id:id,owner_hash:response_owner_hash")
      .eq("booking_id", id)
      .not("response_owner_hash", "is", null),
  ]);
  if (responses.error || links.error)
    throw Error("Unable to load family responses");
  return roster(guests, responses.data as Reply[], links.data as Link[]);
}
