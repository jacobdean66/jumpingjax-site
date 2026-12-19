import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { kidSprite, partyCast } from "./party-cast";

test("the director sprites animate, stay in frame and preserve transparency", async () => {
  for (const [i, action] of (
    ["jump", "wave", "dance", "clap", "shoot", "run"] as const
  ).entries()) {
    const still = kidSprite(i, action, 0);
    assert.notEqual(still, kidSprite(i, action, 0.33));
    for (const time of [0, 0.16, 0.51, 0.88, 1.34, 6.12, 9.97]) {
      const svg = kidSprite(i, action, time);
      assert.doesNotMatch(svg, /NaN|Infinity|<script/);
      const { data, info } = await sharp(Buffer.from(svg))
        .ensureAlpha()
        .extractChannel(3)
        .raw()
        .toBuffer({ resolveWithObject: true });
      assert.equal(info.width, 360);
      assert.equal(info.height, 540);
      assert.equal(
        data.some(
          (a, n) =>
            a > 0 &&
            (n < 360 || n >= 360 * 539 || n % 360 === 0 || n % 360 === 359),
        ),
        false,
        action,
      );
      assert.ok(data.includes(255));
    }
  }
});
test("character art never interpolates external text", () => {
  assert.doesNotMatch(partyCast("<script>alert(1)</script>", 1), /script/);
  assert.doesNotMatch(kidSprite(NaN, "dance", Infinity), /NaN|Infinity/);
});
