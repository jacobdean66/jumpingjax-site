import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import {
  sceneSchema,
  sceneReference,
  direction,
  fiveIdeas,
  freshIdeas,
} from "./scene";
const jpg = (background: string) =>
  sharp({ create: { width: 320, height: 320, channels: 3, background } })
    .jpeg()
    .toBuffer();
const url = (bytes: Buffer) =>
  "data:image/jpeg;base64," + bytes.toString("base64");

test("combine or refine using each accepted reference, previous scene first", async () => {
  const [red, green, blue, white] = await Promise.all(
    ["#f00", "#0f0", "#00f", "#fff"].map(jpg),
  );
  const labels = ["roses", "leaves", "water"];
  const scene = sceneSchema.parse({
    mode: "combine",
    labels,
    extra: [url(green), url(blue)],
  });
  assert.match(direction(scene), /water/);
  const combined = await sceneReference(red, scene);
  const pixel = async (img: Buffer, left: number, top: number) =>
    [
      ...(await sharp(img)
        .extract({ left, top, width: 1, height: 1 })
        .raw()
        .toBuffer()),
    ].map((v) => Math.round(v / 255));
  assert.deepEqual(await pixel(combined, 640, 320), [1, 0, 0]);
  assert.deepEqual(await pixel(combined, 320, 960), [0, 1, 0]);
  assert.deepEqual(await pixel(combined, 960, 960), [0, 0, 1]);
  assert.equal(
    sceneSchema.safeParse({ ...scene, mode: "refine" }).success,
    false,
  );
  const refine = sceneSchema.parse({
    ...scene,
    mode: "refine",
    extra: [url(red), ...scene.extra],
  });
  const next = await sceneReference(white, refine);
  assert.deepEqual(await pixel(next, 320, 320), [1, 1, 1]);
  assert.deepEqual(await pixel(next, 960, 320), [1, 0, 0]);
  assert.match(direction(refine), /last approved scene/);
  assert.equal(
    sceneSchema.safeParse({ ...refine, labels: [...labels, "sky"] }).success,
    false,
  );
  const one = sceneSchema.parse({
    mode: "revise",
    labels: ["roses"],
    extra: [],
  });
  assert.equal(await sceneReference(red, one), red);
});
test("five ideas must be distinct and complete", () => {
  const five = ["First", "Second", "Third", "Fourth", "Fifth"];
  assert.deepEqual(fiveIdeas.parse(five), five);
  assert.deepEqual(
    freshIdeas(
      ["Sail the big blue sea!", "first.", ...five],
      ["Sail the big blue sea"],
    ),
    ["first.", ...five.slice(1)],
  );
  assert.equal(fiveIdeas.safeParse(five.slice(1)).success, false);
  assert.equal(
    fiveIdeas.safeParse([...five.slice(1), " FIFTH "]).success,
    false,
  );
});
