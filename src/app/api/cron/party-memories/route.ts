import { createServiceRoleClient } from "@/lib/supabase/admin";
import { privateJson } from "@/lib/security/request-guard";
import { attendees, bucket, day } from "@/lib/facility-parties/memories/access";
import { makeMovie } from "@/lib/facility-parties/memories/video";
import { email, sign } from "@/lib/facility-parties/reminders/delivery";
import { CANONICAL_PRODUCTION_SITE_URL } from "@/lib/site-url";
export const maxDuration = 300;

export async function GET(req: Request) {
  if (
    !process.env.CRON_SECRET ||
    req.headers.get("authorization") !== "Bearer " + process.env.CRON_SECRET
  )
    return privateJson({ error: "Unauthorized" }, 401);
  if (process.env.VERCEL_ENV !== "production")
    return privateJson({ dry: true });
  try {
    const db = createServiceRoleClient();
    const store = db.storage.from(bucket);
    const albums = () => db.from("party_memory_albums");
    const now = Date.now();
    const garbage = await db.rpc("party_memory_garbage");
    if (garbage.error) throw garbage.error;
    if (garbage.data?.length) {
      const cleanup = await store.remove(
        garbage.data.map((f: { path: string }) => f.path),
      );
      if (cleanup.error) throw cleanup.error;
    }
    const expired = await albums()
      .select("booking_id,facility_bookings!inner(end_time)")
      .lt("facility_bookings.end_time", new Date(now - 30 * day).toISOString())
      .limit(100);
    if (expired.error) throw expired.error;
    if (expired.data.length) {
      const result = await albums()
        .delete()
        .in(
          "booking_id",
          expired.data.map((r) => r.booking_id),
        );
      if (result.error) throw result.error;
    }
    const due = await albums()
      .select(
        "booking_id,revision,retry_at,facility_bookings!inner(end_time,status,child_name)",
      )
      .eq("enabled", true)
      .eq("paused", false)
      .eq("dirty", true)
      .lte("retry_at", new Date(now).toISOString())
      .in("facility_bookings.status", ["confirmed", "approved"])
      .lte("facility_bookings.end_time", new Date(now - day).toISOString())
      .gt("facility_bookings.end_time", new Date(now - 30 * day).toISOString())
      .order("retry_at")
      .limit(1)
      .maybeSingle();
    if (due.error) throw due.error;
    const job = due.data;
    if (job) {
      const id = job.booking_id;
      const claim = await albums()
        .update({ retry_at: new Date(now + 20 * 60000).toISOString() })
        .eq("booking_id", id)
        .eq("revision", job.revision)
        .eq("retry_at", job.retry_at)
        .select("booking_id")
        .maybeSingle();
      if (claim.error) throw claim.error;
      if (claim.data) {
        const rows = await db
          .from("party_memory_photos")
          .select("id")
          .eq("booking_id", id)
          .eq("approved", true)
          .order("consent_at");
        if (rows.error) throw rows.error;
        const party = Array.isArray(job.facility_bookings)
          ? job.facility_bookings[0]
          : job.facility_bookings;
        const movie = await makeMovie(
          party.child_name || "",
          rows.data.map((row) => row.id),
          async (key) => {
            const file = await store.download(id + "/" + key + ".jpg");
            if (file.error) throw file.error;
            return Buffer.from(await file.data.arrayBuffer());
          },
        );
        if (movie) {
          const file = await store.upload(
            id + "/" + job.revision + ".mp4",
            movie,
            { contentType: "video/mp4", cacheControl: "0", upsert: true },
          );
          if (file.error) throw file.error;
        }
        const saved = await albums()
          .update({ video: movie ? job.revision : null, dirty: false })
          .eq("booking_id", id)
          .eq("revision", job.revision)
          .eq("enabled", true)
          .eq("paused", false);
        if (saved.error) throw saved.error;
      }
    }
    const notices = await db
      .from("party_memory_devices")
      .select(
        "booking_id,email_hash,guest_id,party_memory_albums!inner(video,revision,facility_bookings!inner(status,end_time))",
      )
      .eq("notify", true)
      .eq("verified", true)
      .is("notified_at", null)
      .eq("party_memory_albums.enabled", true)
      .eq("party_memory_albums.paused", false)
      .eq("party_memory_albums.dirty", false)
      .not("party_memory_albums.video", "is", null)
      .in("party_memory_albums.facility_bookings.status", [
        "confirmed",
        "approved",
      ])
      .gt(
        "party_memory_albums.facility_bookings.end_time",
        new Date(now - 30 * day).toISOString(),
      )
      .limit(20);
    if (notices.error) throw notices.error;
    for (const n of notices.data) {
      const id = n.booking_id;
      const guest = (await attendees(db, id)).find(
        (g) => g.guest === n.guest_id && g.proof === n.email_hash,
      );
      if (guest)
        await email(
          guest.address,
          "Your Jumping Jax party memories are ready",
          "Your shared album and highlight video are ready. Open " +
            CANONICAL_PRODUCTION_SITE_URL +
            "/party-memories?booking=" +
            id +
            " and verify your waiver email. Downloads are available for 30 days after the party.",
          "memories-" + sign(id + n.email_hash),
        );
      const result = await db
        .from("party_memory_devices")
        .update({ notified_at: new Date().toISOString() })
        .eq("booking_id", id)
        .eq("email_hash", n.email_hash);
      if (result.error) throw result.error;
    }
    return privateJson({ ok: true });
  } catch {
    return privateJson({ error: "Party Memories processing failed." }, 503);
  }
}
