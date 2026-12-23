import assert from "node:assert/strict";
import test from "node:test";
import sharp from "sharp";
import { inspirationStyle } from "./inspiration-style";

test("the reference supplies colors while theme and description steer the design", async () => {
  const image = await sharp({ create: { width: 96, height: 96, channels: 3, background: "#ffffff" } })
    .composite([
      { input: { create: { width: 32, height: 96, channels: 3, background: "#1481e8" } }, top: 0, left: 0 },
      { input: { create: { width: 16, height: 96, channels: 3, background: "#ed216a" } }, top: 0, left: 32 },
    ]).jpeg().toBuffer();
  const sampled = await inspirationStyle(image, "Fortnite", "Use the reference colors");
  assert.equal(sampled.pattern, "burst");
  assert.match(sampled.primary, /^#1[0-9A-F]8[0-9A-F]E[0-9A-F]$/);
  assert.match(sampled.secondary, /^#E[0-9A-F]2[0-9A-F]6[0-9A-F]$/);
  const override = await inspirationStyle(image, "Green gaming party", "Purple with stars");
  assert.deepEqual(override, { primary: "#7C3AED", secondary: sampled.primary, pattern: "stars" });
});

test("a monochrome image still produces distinct colors and supports explicit overrides", async () => {
  const gray = await sharp({ create: { width: 64, height: 64, channels: 3, background: "#888888" } })
    .toColourspace("b-w").jpeg().toBuffer();
  const result = await inspirationStyle(gray, "Birthday", "");
  assert.notEqual(result.primary, result.secondary);
  for (const color of [result.primary, result.secondary]) assert.match(color, /^#[A-F0-9]{6}$/);
  assert.deepEqual(await inspirationStyle(gray, "Fortnite", "Minimal, #123456 and #daeafe"), {
    primary: "#123456", secondary: "#DAEAFE", pattern: "minimal",
  });
  assert.deepEqual(await inspirationStyle(gray, "Space", "Purple and pink, no stars"), {
    primary: "#7C3AED", secondary: "#DB2777", pattern: "minimal",
  });
});
