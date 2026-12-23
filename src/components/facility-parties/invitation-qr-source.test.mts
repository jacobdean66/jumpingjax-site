import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import jsQR from "jsqr";
import qr from "qrcode-generator";
import { encodeInvitationQr } from "./InvitationQrSource";

test("compact print QR keeps each party's exact destination at card and sheet sizes", async () => {
  for (const id of ["a", "b"]) {
    const url =
      "https://www.jumpingjaxllc.com/facility-parties/waiver?booking=" +
      id.repeat(36) +
      "&date=2027-01-03";
    const bytes = Buffer.from(
      encodeInvitationQr(url, true).split(",")[1],
      "base64",
    );
    const previous = qr(0, "M");
    previous.addData(url);
    previous.make();
    assert.ok(bytes.length < previous.createSvgTag(8, 32).length / 2);
    for (const size of [220, 440]) {
      const pixels = await sharp(bytes)
        .resize(size, size)
        .ensureAlpha()
        .raw()
        .toBuffer();
      assert.equal(jsQR(new Uint8ClampedArray(pixels), size, size)?.data, url);
    }
  }
});
