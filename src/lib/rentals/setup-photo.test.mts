import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import sharp from "sharp";
import type { SupabaseClient } from "@supabase/supabase-js";
import { BookingBodyError, normalizeSetupPhoto, readRentalBookingBody, saveSetupPhoto, setupPhotoPath } from "./setup-photo-server";
import { SETUP_PHOTO_MAX_BYTES } from "./setup-photo";

const png = async () => sharp({ create: { width: 2000, height: 1000, channels: 3, background: "blue" } }).png().withMetadata({ exif: { IFD0: { Artist: "Remove metadata" } } }).toBuffer();
const file = (bytes: Uint8Array, name = "setup.png", type = "image/png") => new File([new Uint8Array(bytes)], name, { type });
const req = (body: BodyInit) => new Request("https://example.test/api/book", { body, method: "POST" });

test("existing JSON bookings do not need a photo or a new payload", async () => {
  assert.deepEqual(await readRentalBookingBody(req('{"idempotency_key":"test"}')), { body: { idempotency_key: "test" }, photo: null });
});

test("optional image travels with the booking and is resized to a metadata-free JPEG", async () => {
  const body = new FormData();
  body.set("booking", '{"idempotency_key":"test"}');
  body.set("setup_photo", file(await png()));
  const parsed = await readRentalBookingBody(req(body));
  assert.deepEqual(parsed.body, { idempotency_key: "test" });
  assert.ok(parsed.photo);
  const { format, width, height, exif, xmp } = await sharp(await normalizeSetupPhoto(parsed.photo)).metadata();
  assert.deepEqual({ format, width, height, exif, xmp }, { format: "jpeg", width: 1600, height: 800, exif: undefined, xmp: undefined });
});

test("invalid image data and oversized bodies are rejected with no booking write", async () => {
  await assert.rejects(normalizeSetupPhoto(file(Buffer.from("not a photo"))), BookingBodyError);
  await assert.rejects(readRentalBookingBody(req("x".repeat(66_000))), { status: 413 });
  const body = new FormData();
  body.set("booking", "{}");
  body.set("setup_photo", file(new Uint8Array(SETUP_PHOTO_MAX_BYTES + 1)));
  await assert.rejects(readRentalBookingBody(req(body)), { status: 413 });
});

test("private storage uses booking ID only, refuses a public bucket and doesn't overwrite on retry", async () => {
  let publicBucket = true;
  let exists = false;
  const storage = {
    getBucket: async () => ({ data: { public: publicBucket }, error: null }),
    from: (bucket: string) => {
      assert.equal(bucket, "rental-setup-photos");
      return {
        upload: async (path: string, _bytes: Buffer, options: { upsert: boolean }) => {
          assert.equal(path, "123/setup.jpg");
          assert.equal(options.upsert, false);
          if (exists) return { error: new Error("duplicate") };
          exists = true;
          return { error: null };
        },
        exists: async () => ({ data: exists, error: null }),
      };
    },
  } as unknown as SupabaseClient["storage"];
  const db = { storage } as SupabaseClient;
  assert.equal(setupPhotoPath("../123"), null);
  assert.equal(await saveSetupPhoto(db, "123", Buffer.from("unused")), "unavailable");
  assert.equal(exists, false);
  publicBucket = false;
  assert.equal(await saveSetupPhoto(db, "123", Buffer.from("fixture")), "saved");
  assert.equal(await saveSetupPhoto(db, "123", Buffer.from("different fixture")), "existing");
});

test("photo prompt is on the final step and staff authentication precedes reads", () => {
  const page = readFileSync(new URL("../../components/booking/RentalBookingPanel.tsx", import.meta.url), "utf8");
  assert.ok(page.indexOf("step === 4 && <RentalSetupPhoto") < page.indexOf('step === 4 ? "Submit request"'));
  assert.match(page, /body: form \?\? payload/);
  const staff = readFileSync(new URL("../../app/api/admin/rentals/[id]/setup-photo/route.ts", import.meta.url), "utf8");
  assert.ok(staff.indexOf("await verifyAdminAccess()") < staff.indexOf(".download(path)"));
  assert.match(staff, /private, no-store/);
  const booking = readFileSync(new URL("../../app/api/book/route.ts", import.meta.url), "utf8");
  assert.ok(booking.indexOf("await insertPendingBooking(bookingInput)") < booking.indexOf("await saveSetupPhoto("));
});
