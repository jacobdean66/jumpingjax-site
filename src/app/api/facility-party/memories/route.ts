import {
  parentCookie,
  parentDevice,
  parentProof,
  parentMatches,
  validParentProof,
} from "@/lib/facility-parties/memories/parent";
import { CANONICAL_PRODUCTION_SITE_URL } from "@/lib/site-url";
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
      "parentSignIn",
      "parentLink",
      "parentLogout",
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
      "finish",
      "publish",
      "reopen",
      "logout",
    ]),
    host: z.string().max(512).optional(),
    value: z.boolean().optional(),
    first: z.string().trim().min(1).max(100).optional(),
    last: z.string().trim().min(1).max(100).optional(),
    proof: z.string().max(150).optional(),
    address: z.string().trim().email().max(254).optional(),
    code: z
      .string()
      .regex(/^\d{6}$/)
      .optional(),
    revision: z.string().uuid().optional(),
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
    const parent = parentDevice(req, id);
    const dashboard = !!host && hasHostGuestListAccess(id, host);
    const manager = dashboard || parent.active;
    if (host && !dashboard) return fail("Reopen your host dashboard.", 403);
    if (action === "parentLogout")
      return parentCookie(privateJson({ ok: true }), id, "clear");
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
      .select(
        "enabled,paused,revision,video,dirty,video_available_at,video_approved,review_closed",
      )
      .eq("booking_id", id)
      .maybeSingle();
    if (readError) throw readError;
    if (admin)
      return privateJson({
        enabled: !!album?.enabled,
        paused: !!album?.paused,
      });
    const enabled = !!album?.enabled && party.status !== "pending";
    if (action === "status") {
      const response = privateJson({
        enabled: enabled && (manager || parent.known || !album?.paused),
        paused: !!album?.paused,
      });
      return dashboard && !parent.active
        ? parentCookie(response, id, "known")
        : response;
    }
    if (!enabled || !album) return fail("Party Memories is off.", 403);
    if (action === "parentLink") {
      if (!validParentProof(id, "link", parsed.data.proof ?? ""))
        return fail("This link has expired. Sign in again.", 403);
      return parentCookie(privateJson({ ok: true }), id, "active");
    }
    if (action === "parentSignIn" && parsed.data.first && parsed.data.last) {
      const limited = rateLimit(req, {
        scope: "parent-login-" + id,
        limit: 8,
        windowMs: 900000,
      });
      if (limited) return limited;
      const owner = await db
        .from("facility_bookings")
        .select("parent_name,customer_name,email")
        .eq("id", id)
        .maybeSingle();
      if (owner.error) throw owner.error;
      const record = owner.data;
      if (
        record &&
        parentMatches(
          record.parent_name?.trim() || record.customer_name || "",
          parsed.data.first,
          parsed.data.last,
        )
      ) {
        if (
          parent.known ||
          validParentProof(id, "review", parsed.data.proof ?? "")
        )
          return parentCookie(privateJson({ signedIn: true }), id, "active");
        if (record.email) {
          const slot = Math.floor(Date.now() / 300000);
          const proof = parentProof(id, "link", (slot + 3) * 300000);
          await email(
            record.email,
            "Review your Jumping Jax party photos",
            "Open your private parent controls to approve or deny photos. This link expires in 10–15 minutes. Keep it private. Ignore this email if you did not request it.\n\n" +
              CANONICAL_PRODUCTION_SITE_URL +
              "/party-memories?booking=" +
              id +
              "#parent=" +
              proof,
            "memory-parent-" + sign(id + ":" + slot),
          );
        }
      }
      return privateJson({ signedIn: false });
    }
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
    const previewProof = () => sign("preview:" + id + ":" + album.revision);
    const video = videoWindow(party.end_time, album.video_available_at);
    const expired = !!album.video_available_at && video.seconds === 0;
    const rendered =
      !album.dirty &&
      !!album.video &&
      album.video === album.revision &&
      !expired;
    const released = rendered && album.video_approved && video.ready;
    if (["finish", "publish", "reopen"].includes(action)) {
      if (!manager) return fail("Parent sign-in required.", 403);
      if (album.paused || expired || parsed.data.revision !== album.revision)
        return fail("Refresh the album before continuing.", 409);
      if (action === "finish") {
        const result = await db.rpc("finish_party_review", {
          p_booking: id,
          p_revision: album.revision,
        });
        if (result.error) throw result.error;
        if (!result.data)
          return fail(
            "Review every photo and approve at least one, then refresh.",
            409,
          );
      } else {
        if (!album.review_closed || (action === "publish" && !rendered))
          return fail("Finish reviewing the current photos first.", 409);
        if (
          action === "publish" &&
          !matches(parsed.data.proof ?? "", previewProof())
        )
          return fail("Preview the current video first.", 409);
        const update =
          action === "publish"
            ? {
                video_approved: true,
                video_available_at:
                  album.video_available_at ?? new Date().toISOString(),
                parent_notice: null,
              }
            : {
                review_closed: false,
                video_approved: false,
                parent_notice: null,
              };
        let change = albums()
          .update(update)
          .eq("booking_id", id)
          .eq("revision", album.revision)
          .eq("review_closed", true)
          .eq("enabled", true)
          .eq("paused", false);
        if (action === "publish")
          change = change
            .eq("video_approved", false)
            .eq("video", album.revision)
            .eq("dirty", false);
        const result = await change.select("booking_id").maybeSingle();
        if (result.error) throw result.error;
        if (!result.data)
          return fail("This album has changed. Please refresh.", 409);
      }
      return privateJson({ ok: true });
    }
    if (action === "upload" && image && consent) {
      if (!window.upload || album.paused || album.review_closed)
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
    const videoReady = !!released || (manager && rendered);
    if (action === "movie" && videoReady) {
      const path = id + "/" + album.video + ".mp4";
      const signed = await store.createSignedUrl(
        path,
        album.video_available_at ? video.seconds : 300,
        value ? { download: "Jumping-Jax-Memories.mp4" } : undefined,
      );
      if (!signed.data) throw Error();
      return privateJson({
        url: signed.data.signedUrl,
        proof: manager && album.review_closed ? previewProof() : undefined,
        revision: manager ? album.revision : undefined,
      });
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
      manager,
      paused: album.paused,
      upload: window.upload && !album.paused && !album.review_closed,
      closed: album.review_closed,
      released: !!released,
      revision: manager ? album.revision : undefined,
      pendingReview: rendered && !released,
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
