import { createServiceRoleClient } from "@/lib/supabase/admin";
import { privateJson } from "@/lib/security/request-guard";
import {
  attendees,
  bucket,
  day,
  releaseDelay,
  videoDuration,
} from "@/lib/facility-parties/memories/access";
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
    const cutoff = new Date(now - videoDuration).toISOString();
    const old = await albums()
      .select("booking_id,video")
      .not("video", "is", null)
      .lte("video_available_at", cutoff)
      .limit(100);
    if (old.error) throw old.error;
    if (old.data.length) {
      const removed = await store.remove(
        old.data.map((row) => row.booking_id + "/" + row.video + ".mp4"),
      );
      if (removed.error) throw removed.error;
      const cleared = await albums()
        .update({ video: null })
        .in(
          "booking_id",
          old.data.map((row) => row.booking_id),
        )
        .lte("video_available_at", cutoff);
      if (cleared.error) throw cleared.error;
    }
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
        "booking_id,revision,retry_at,video_available_at,facility_bookings!inner(end_time,status,child_name)",
      )
      .eq("enabled", true)
      .eq("paused", false)
      .eq("dirty", true)
      .or("video_available_at.is.null,video_available_at.gt." + cutoff)
      .lte("retry_at", new Date(now).toISOString())
      .in("facility_bookings.status", ["confirmed", "approved"])
      .lte("facility_bookings.end_time", new Date(now).toISOString())
      .gt("facility_bookings.end_time", new Date(now - 30 * day).toISOString())
      .order("retry_at")
      .limit(3);
    if (due.error) throw due.error;
    const results = await Promise.allSettled(
      due.data.map(async (job) => {
        const id = job.booking_id;
        const claim = await albums()
          .update({ retry_at: new Date(now + 5 * 60000).toISOString() })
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
          const release =
            job.video_available_at ??
            (movie
              ? new Date(
                  Math.max(
                    Date.now(),
                    Date.parse(party.end_time) + releaseDelay,
                  ),
                ).toISOString()
              : null);
          const saved = await albums()
            .update({
              video: movie ? job.revision : null,
              video_available_at: release,
              dirty: false,
            })
            .eq("booking_id", id)
            .eq("revision", job.revision)
            .eq("enabled", true)
            .eq("paused", false);
          if (saved.error) throw saved.error;
        }
      }),
    );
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
      .lte(
        "party_memory_albums.video_available_at",
        new Date(now).toISOString(),
      )
      .gt("party_memory_albums.video_available_at", cutoff)
      .lte(
        "party_memory_albums.facility_bookings.end_time",
        new Date(now - releaseDelay).toISOString(),
      )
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
            " and verify your waiver email. The video is available for 48 hours from its first release. Photos are available for 30 days after the party.",
          "memories-" + sign(id + n.email_hash),
        );
      const result = await db
        .from("party_memory_devices")
        .update({ notified_at: new Date().toISOString() })
        .eq("booking_id", id)
        .eq("email_hash", n.email_hash);
      if (result.error) throw result.error;
    }
    if (results.some((r) => r.status === "rejected"))
      throw Error("Render failed");
    const tick = await db
      .from("party_memory_schedule")
      .upsert({ singleton: true, completed_at: new Date().toISOString() });
    if (tick.error) throw tick.error;
    return privateJson({ ok: true });
  } catch {
    return privateJson({ error: "Party Memories processing failed." }, 503);
  }
}
