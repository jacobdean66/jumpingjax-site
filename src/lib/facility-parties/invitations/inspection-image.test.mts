import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import qr from "qrcode-generator";
import { scanInvitation, redactCode } from "./inspection-image.ts";
import { savedReleaseBlocked } from "./release.ts";

test("Visual review only receives a verified card with its actual code removed", async () => {
  const destination = "https://example.test/waiver?booking=sample";
  const symbol = qr(0, "M");
  symbol.addData(destination);
  symbol.make();
  const image = await sharp({
    create: { width: 720, height: 540, channels: 3, background: "#222" },
  })
    .composite([
      { input: Buffer.from(symbol.createSvgTag(6, 24)), left: 20, top: 15 },
    ])
    .jpeg()
    .toBuffer();
  const read = async (image: Buffer) =>
    new Uint8ClampedArray(await sharp(image).ensureAlpha().raw().toBuffer());
  const pixels = await read(image);
  assert.equal(scanInvitation(pixels, 720, 540, destination + "other"), null);
  const box = scanInvitation(pixels, 720, 540, destination);
  assert.ok(box);
  const redacted = await read(await redactCode(image, box));
  assert.equal(scanInvitation(redacted, 720, 540, destination), null);
  assert.ok(redacted[(100 * 720 + 100) * 4] > 245);
  assert.ok(redacted[(490 * 720 + 680) * 4] < 50);
});

test("Existing invitations without studioRevision honor saved failed inspections", async () => {
  const db = {
    from() {
      return this;
    },
    select() {
      return this;
    },
    eq() {
      return this;
    },
    order() {
      return this;
    },
    limit() {
      return { data: [{ inspection: { errors: ["QR failed"] } }] };
    },
  };
  assert.equal(
    await savedReleaseBlocked(
      db as never,
      "sample",
      { headline: "Birthday" },
      {},
    ),
    true,
  );
});
