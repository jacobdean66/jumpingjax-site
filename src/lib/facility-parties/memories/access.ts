import { sign } from "../reminders/delivery";
import type { SupabaseClient } from "@supabase/supabase-js";

export const bucket = "party-memories";
export const day = 86400000;
export const releaseDelay = 5 * 60000;
export const videoDuration = 2 * day;
export function videoWindow(
  end: string,
  firstRelease: string | null,
  now = Date.now(),
) {
  const target = Date.parse(end) + releaseDelay;
  const start = firstRelease ? Date.parse(firstRelease) : target;
  const expires = Math.min(start + videoDuration, Date.parse(end) + 30 * day);
  return {
    start: new Date(start).toISOString(),
    expires: firstRelease ? new Date(expires).toISOString() : null,
    ready: !!firstRelease && now >= target && now >= start && now < expires,
    seconds: Math.max(0, Math.min(300, Math.floor((expires - now) / 1000))),
  };
}
export function windowFor(end: string, now = Date.now()) {
  const time = Date.parse(end);
  return {
    upload: now < time + day,
    available: now < time + 30 * day,
    expires: new Date(time + 30 * day).toISOString(),
  };
}
export function emailProof(id: string, address: string) {
  return sign("memories-email:" + id + ":" + address.trim().toLowerCase());
}
export async function attendees(db: SupabaseClient, id: string) {
  const { data, error } = await db
    .from("facility_party_guests")
    .select("id,waiver_submissions!inner(signer_email,status)")
    .eq("booking_id", id)
    .not("checked_in_at", "is", null)
    .eq("waiver_submissions.status", "completed");
  if (error) throw Error("Attendance unavailable");
  return (data ?? []).flatMap((row) => {
    const waiver = Array.isArray(row.waiver_submissions)
      ? row.waiver_submissions[0]
      : row.waiver_submissions;
    const address = waiver?.signer_email?.trim().toLowerCase();
    return address
      ? [
          {
            guest: row.id as string,
            address: address as string,
            proof: emailProof(id, address),
          },
        ]
      : [];
  });
}
export function photoAccess(
  host: boolean,
  viewer: string,
  photo: { approved: boolean; owner_hash: string },
) {
  return host || photo.approved || photo.owner_hash === viewer;
}
