import { partyJobsEnabled } from "@/lib/deployment-runtime";
import { createServiceRoleClient } from "@/lib/supabase/admin";
import { privateJson } from "@/lib/security/request-guard";
import {
  attendees,
  bucket,
  day,
  videoDuration,
} from "@/lib/facility-parties/memories/access";
import { parentProof } from "@/lib/facility-parties/memories/parent";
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
  if (!partyJobsEnabled())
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
    const renderQueue = () =>
      albums()
        .select(
          "booking_id,revision,retry_at,video_available_at,facility_bookings!inner(end_time,status,child_name)",
        )
        .eq("enabled", true)
        .eq("paused", false)
        .eq("dirty", true)
        .or("video_available_at.is.null,video_available_at.gt." + cutoff)
        .lte("retry_at", new Date(now).toISOString())
        .in("facility_bookings.status", ["confirmed", "approved"])
        .gt(
          "facility_bookings.end_time",
          new Date(now - 30 * day).toISOString(),
        )
        .order("retry_at")
        .limit(3);
    // A parent can finish early. Otherwise prepare a private draft automatically at party end.
    const [early, due] = await Promise.all([
      renderQueue()
        .eq("review_closed", true)
        .gt("facility_bookings.end_time", new Date(now).toISOString()),
      renderQueue().lte(
        "facility_bookings.end_time",
        new Date(now).toISOString(),
      ),
    ]);
    if (due.error || early.error) throw Error("Render queue unavailable");
    const results = await Promise.allSettled(
      [...early.data, ...due.data].slice(0, 3).map(async (job) => {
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
          const saved = await albums()
            .update({
              video: movie ? job.revision : null,
              video_approved: false,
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
    const parentJobs = await albums()
      .select(
        "booking_id,revision,video,video_approved,video_available_at,facility_bookings!inner(email,status,end_time)",
      )
      .eq("enabled", true)
      .eq("paused", false)
      .eq("review_closed", true)
      .eq("dirty", false)
      .is("parent_notice", null)
      .not("video", "is", null)
      .or("video_available_at.is.null,video_available_at.gt." + cutoff)
      .in("facility_bookings.status", ["confirmed", "approved"])
      .gt("facility_bookings.end_time", new Date(now - 30 * day).toISOString())
      .limit(10);
    if (parentJobs.error) throw parentJobs.error;
    const parentResults = await Promise.allSettled(
      parentJobs.data.map(async (row) => {
        const party = Array.isArray(row.facility_bookings)
          ? row.facility_bookings[0]
          : row.facility_bookings;
        if (row.video !== row.revision || !party.email) return;
        const released = row.video_approved;
        const state = released ? "released" : "preview";
        const reviewUntil = Math.min(
          Date.parse(party.end_time) + 30 * day,
          (released
            ? Date.parse(row.video_available_at)
            : Math.floor(now / 300000) * 300000) + videoDuration,
        );
        const link =
          CANONICAL_PRODUCTION_SITE_URL +
          "/party-memories?booking=" +
          row.booking_id +
          "#review=" +
          parentProof(row.booking_id, "review", reviewUntil);
        const until = Math.min(
          Date.parse(row.video_available_at) + videoDuration,
          Date.parse(party.end_time) + 30 * day,
        );
        await email(
          party.email,
          released
            ? "Your Jumping Jax album and video are ready"
            : "Your private Jumping Jax video preview is ready",
          (released
            ? "Download your approved video and photo album. Video access ends " +
              new Date(until).toLocaleString("en-US", {
                timeZone: "America/New_York",
                timeZoneName: "short",
              }) +
              ". Photos remain available for 30 days after the party."
            : "Watch your private preview and decide whether to share it. Guests cannot see the video until you approve it.") +
            "\n\nKeep this link private. Sign in with the first and last name on your booking. After two days, use the invitation to request a new sign-in link.\n" +
            link,
          "parent-" + state + "-" + sign(row.booking_id + row.revision),
        );
        const saved = await albums()
          .update({ parent_notice: state })
          .eq("booking_id", row.booking_id)
          .eq("revision", row.revision)
          .eq("video_approved", released);
        if (saved.error) throw saved.error;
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
      .eq("party_memory_albums.video_approved", true)
      .lte(
        "party_memory_albums.video_available_at",
        new Date(now).toISOString(),
      )
      .gt("party_memory_albums.video_available_at", cutoff)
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
    if ([...results, ...parentResults].some((r) => r.status === "rejected"))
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
