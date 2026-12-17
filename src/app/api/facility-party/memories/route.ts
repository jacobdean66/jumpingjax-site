import { createHash, randomInt, randomUUID } from "node:crypto";
import { z } from "zod";
import sharp from "sharp";
import { privateJson, validateOwnerPost } from "@/lib/security/request-guard";
import { rateLimit } from "@/lib/rate-limit";
import { createServiceRoleClient } from "@/lib/supabase/admin";
import { verifyAdminAccess } from "@/lib/admin/session";
import { household } from "@/lib/facility-parties/household-store";
import { hasHostGuestListAccess } from "@/lib/facility-parties/host-guest-list";
import {
  sign,
  email,
  matches,
} from "@/lib/facility-parties/reminders/delivery";
import {
  attendees,
  photoAccess,
  bucket,
  windowFor,
  videoWindow,
} from "@/lib/facility-parties/memories/access";

const input = z
  .object({
    id: z.string().uuid(),
    action: z.enum([
      "setting",
      "enable",
      "status",
      "request",
      "confirm",
      "list",
      "upload",
      "approve",
      "remove",
      "pause",
      "notify",
      "movie",
      "logout",
    ]),
    host: z.string().max(512).optional(),
    value: z.boolean().optional(),
    address: z.string().trim().email().max(254).optional(),
    code: z
      .string()
      .regex(/^\d{6}$/)
      .optional(),
    photo: z.string().uuid().optional(),
    image: z.string().max(4100000).optional(),
    consent: z.literal(true).optional(),
  })
  .strict();
const fail = (error: string, status = 400) => privateJson({ error }, status);
const denied = () =>
  fail("Check in and verify your waiver email to open this album.", 403);

export async function POST(req: Request) {
  const guard =
    validateOwnerPost(req) ??
    rateLimit(req, { scope: "memory-api", limit: 600, windowMs: 3600000 });
  if (guard) return guard;
  const parsed = input.safeParse(await req.json().catch(() => null));
  if (!parsed.success)
    return fail("Check your selection or try a smaller photo.");
  const { id, action, host, value, address, code, photo, image, consent } =
    parsed.data;
  try {
    const db = createServiceRoleClient();
    const albums = () => db.from("party_memory_albums");
    const devices = () => db.from("party_memory_devices");
    const photos = () => db.from("party_memory_photos");
    const store = db.storage.from(bucket);
    const admin = action === "setting" || action === "enable";
    if (admin && !(await verifyAdminAccess()).ok)
      return fail("Staff sign-in required.", 403);
    const manager = !!host && hasHostGuestListAccess(id, host);
    if (host && !manager) return fail("Reopen your host dashboard.", 403);
    const { data: party, error } = await db
      .from("facility_bookings")
      .select("status,end_time")
      .eq("id", id)
      .maybeSingle();
    if (error) throw error;
    if (
      !party ||
      !party.end_time ||
      !["confirmed", "approved", "pending"].includes(party.status)
    )
      return fail("Party unavailable.", 404);
    const window = windowFor(party.end_time);
    if (!window.available) return fail("This album has expired.", 410);
    if (action === "enable" && value !== undefined) {
      const update = await albums().upsert(
        { booking_id: id, enabled: value },
        { onConflict: "booking_id" },
      );
      if (update.error) throw update.error;
      return privateJson({ enabled: value });
    }
    const { data: album, error: readError } = await albums()
      .select("enabled,paused,revision,video,dirty,video_available_at")
      .eq("booking_id", id)
      .maybeSingle();
    if (readError) throw readError;
    if (admin)
      return privateJson({
        enabled: !!album?.enabled,
        paused: !!album?.paused,
      });
    const enabled = !!album?.enabled && party.status !== "pending";
    if (action === "status")
      return privateJson({
        enabled: enabled && (manager || !album?.paused),
        paused: !!album?.paused,
      });
    if (!enabled || !album) return fail("Party Memories is off.", 403);
    if (manager && action === "pause" && value !== undefined) {
      const result = await albums()
        .update({ paused: value })
        .eq("booking_id", id);
      if (result.error) throw result.error;
      return privateJson({ ok: true });
    }
    if (album.paused && !manager)
      return fail("The host paused photo sharing.", 403);
    const device = household(req, id);
    const hash = (pin: string) =>
      sign("memory-pin:" + id + ":" + device.owner + ":" + pin);
    if (action === "request" && address) {
      const limited = rateLimit(req, {
        scope: "memory-code-" + id,
        limit: 90,
        windowMs: 900000,
      });
      if (limited) return limited;
      const response = device.save(privateJson({ ok: true }));
      const guest = (await attendees(db, id)).find(
        (g) => g.address === address.toLowerCase(),
      );
      if (!guest) return response;
      const recent = await devices()
        .select("guest_id")
        .eq("booking_id", id)
        .eq("email_hash", guest.proof)
        .gte("requested_at", new Date(Date.now() - 60000).toISOString())
        .limit(1);
      if (recent.error) throw recent.error;
      if (recent.data.length) return response;
      const pin = String(randomInt(100000, 1000000));
      const write = await devices().upsert({
        booking_id: id,
        owner_hash: device.owner,
        guest_id: guest.guest,
        email_hash: guest.proof,
        challenge: hash(pin),
        requested_at: new Date().toISOString(),
        verified: false,
        notify: false,
        notified_at: null,
        attempts: 0,
      });
      if (write.error) throw write.error;
      await email(
        guest.address,
        "Your Jumping Jax photo code",
        "Enter " +
          pin +
          " to open Party Memories on the device that requested it. This code expires in 10 minutes. Ignore this email if you did not request it.",
        randomUUID(),
      );
      return response;
    }
    const current = await devices()
      .select(
        "verified,challenge,attempts,requested_at,guest_id,email_hash,notify",
      )
      .eq("booking_id", id)
      .eq("owner_hash", device.owner)
      .maybeSingle();
    if (current.error) throw current.error;
    const member = current.data;
    if (action === "logout") {
      const result = await devices()
        .delete()
        .eq("booking_id", id)
        .eq("owner_hash", device.owner);
      if (result.error) throw result.error;
      return privateJson({ ok: true });
    }
    if (!manager) {
      if (!member) return denied();
      if (action === "confirm" && code) {
        if (
          !member.challenge ||
          member.attempts >= 5 ||
          Date.now() - Date.parse(member.requested_at) > 600000
        )
          return fail("Request a new code.");
        const valid = matches(hash(code), member.challenge);
        const result = await devices()
          .update(
            valid
              ? { verified: true, challenge: null }
              : { attempts: member.attempts + 1 },
          )
          .eq("booking_id", id)
          .eq("owner_hash", device.owner)
          .eq("challenge", member.challenge)
          .eq("attempts", member.attempts)
          .select("verified")
          .maybeSingle();
        if (!result.data?.verified)
          return fail("Check the code or request a new one.");
        return privateJson({ ok: true });
      }
      if (
        !member.verified ||
        !(await attendees(db, id)).some(
          (g) => g.guest === member.guest_id && g.proof === member.email_hash,
        )
      )
        return denied();
    }
    const owner = manager ? sign("memory-host:" + id) : member!.email_hash;
    if (action === "notify" && !manager && value !== undefined) {
      const result = await devices()
        .update({ notify: value })
        .eq("booking_id", id)
        .eq("email_hash", owner)
        .eq("verified", true);
      if (result.error) throw result.error;
      return privateJson({ ok: true });
    }
    if (action === "upload" && image && consent) {
      if (!window.upload || album.paused)
        return fail("Uploads have closed.", 409);
      const limited = rateLimit(req, {
        scope: "memory-upload-" + device.owner,
        limit: 100,
        windowMs: 3600000,
      });
      if (limited) return limited;
      const bytes = Buffer.from(image, "base64");
      let clean: Buffer;
      try {
        const decoder = sharp(bytes, {
          limitInputPixels: 50000000,
          failOn: "error",
        });
        const meta = await decoder.metadata();
        if (
          !["jpeg", "png", "webp"].includes(meta.format) ||
          !meta.width ||
          !meta.height ||
          (meta.pages && meta.pages > 1)
        )
          throw Error();
        clean = await decoder
          .rotate()
          .resize(4096, 4096, { fit: "inside", withoutEnlargement: true })
          .jpeg({ quality: 93, mozjpeg: true })
          .toBuffer();
      } catch {
        return fail("Choose a still JPEG, PNG or WebP photo.");
      }
      const key = randomUUID();
      const path = id + "/" + key + ".jpg";
      const uploaded = await store.upload(path, clean, {
        contentType: "image/jpeg",
        cacheControl: "0",
      });
      if (uploaded.error) throw uploaded.error;
      const write = await photos().insert({
        id: key,
        booking_id: id,
        owner_hash: owner,
        checksum: createHash("sha256").update(clean).digest("hex"),
        approved: manager,
      });
      if (write.error) {
        await store.remove([path]);
        return fail(
          write.error.code === "23505"
            ? "That photo is already in this album."
            : "The album is full or no longer accepting photos.",
          409,
        );
      }
      return privateJson({ ok: true });
    }
    if (action === "approve" && manager && photo) {
      const result = await photos()
        .update({ approved: true })
        .eq("booking_id", id)
        .eq("id", photo)
        .eq("approved", false);
      if (result.error) throw result.error;
      return privateJson({ ok: true });
    }
    if (action === "remove" && photo) {
      let query = photos().delete().eq("booking_id", id).eq("id", photo);
      if (!manager) query = query.eq("owner_hash", owner);
      const removed = await query.select("id").maybeSingle();
      if (!removed.data) return fail("Photo unavailable.", 404);
      await store.remove([id + "/" + photo + ".jpg"]);
      return privateJson({ ok: true });
    }
    const video = videoWindow(party.end_time, album.video_available_at);
    const videoReady =
      video.ready &&
      video.seconds > 0 &&
      !album.dirty &&
      !!album.video &&
      album.video === album.revision;
    if (action === "movie" && videoReady) {
      const path = id + "/" + album.video + ".mp4";
      const signed = await store.createSignedUrl(
        path,
        video.seconds,
        value ? { download: "Jumping-Jax-Memories.mp4" } : undefined,
      );
      if (!signed.data) throw Error();
      return privateJson({ url: signed.data.signedUrl });
    }
    if (action !== "list") return fail("Action unavailable.", 403);
    const rows = await photos()
      .select("id,owner_hash,approved")
      .eq("booking_id", id)
      .order("consent_at");
    if (rows.error) throw rows.error;
    const visible = rows.data.filter((p) => photoAccess(manager, owner, p));
    const links = visible.length
      ? await store.createSignedUrls(
          visible.map((p) => id + "/" + p.id + ".jpg"),
          300,
        )
      : { data: [], error: null };
    if (links.error || !links.data) throw Error();
    const urls = new Map(links.data.map((item) => [item.path, item.signedUrl]));
    return privateJson({
      paused: album.paused,
      upload: window.upload && !album.paused,
      expires: window.expires,
      videoReady,
      videoStart: video.start,
      serverTime: Date.now(),
      videoExpires: video.expires,
      notify: member?.notify === true,
      photos: visible.map((p) => ({
        id: p.id,
        approved: p.approved,
        own: p.owner_hash === owner,
        url: urls.get(id + "/" + p.id + ".jpg"),
      })),
    });
  } catch {
    return fail(
      "Party Memories is temporarily unavailable. Please try again.",
      503,
    );
  }
}
