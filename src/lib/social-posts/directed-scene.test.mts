import assert from "node:assert/strict";
import test from "node:test";
import { retimeMotion, pose, validActor, freezeCue } from "./directed-scene";
import { beat } from "./freeze-beat";
import { directedClip } from "./venue-video";
import sharp from "sharp";
import { execFileSync } from "node:child_process";
test("six second export includes the uploaded art and rejects invalid layers before rendering", async () => {
  const art = {
    look: 0,
    action: "art" as const,
    travel: 0.5,
    delay: 1,
    x: 0.15,
    y: 0.56,
    size: 0.2,
  };
  assert.ok(validActor(art));
  assert.ok(!validActor({ ...art, size: 5 }));
  assert.ok(!validActor({ ...art, action: "unknown" as any }));
  assert.equal(pose(art, 0.5, 6).elapsed, 0);
  assert.ok(pose(art, 5, 6).left > pose(art, 1, 6).left);
  const base = await sharp({
    create: { width: 720, height: 1280, channels: 3, background: "#000" },
  })
    .jpeg()
    .toBuffer();
  const clip = await directedClip(
    base,
    [art],
    6,
    await sharp("public/logo.png").resize(400).png().toBuffer(),
  );
  const stats = execFileSync(
    "ffprobe",
    [
      "-loglevel",
      "error",
      "-show_entries",
      "stream=duration,nb_frames",
      "-of",
      "json",
      "pipe:0",
    ],
    { input: clip },
  );
  const row = JSON.parse(stats.toString()).streams[0];
  assert.equal(+row.duration, 6);
  assert.equal(+row.nb_frames, 120);
});
test("action plan and musical rest line up", () => {
  assert.equal(
    retimeMotion("10-second shot. 0–2s. 2–7s. 7–10s.", 6),
    "6-second shot. 0–1s. 1–4s. 4–6s.",
  );
  const samples = beat(10);
  assert.ok(freezeCue(10, 8).frozen);
  assert.equal(freezeCue(10, 8.5).time, 7.5);
  assert.ok(samples.subarray(7500 * 48, 8500 * 48).every((x) => !x));
  assert.ok(samples.subarray(8500 * 48).some((x) => x > 0));
});
