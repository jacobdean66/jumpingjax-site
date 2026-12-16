import { opacityPreview } from "./command";
import test from "node:test";
import assert from "node:assert/strict";
import {
  commandLayout,
  resolveCommand,
  wantsCardEdit,
  explicitBackdrop,
} from "./command";
import { adviceSchema } from "./correction";
import { fitPictureToCard, layer, starter, studioSchema, warnings } from "./studio";
import { resolveInvitationSnapshot } from "./snapshot";

const request =
  "Change up the characters and back ground and make the whole theme picture cover the whole card and be opaque enough to see through";
const plain = adviceSchema.parse({ reply: "Try it" });
test("an artwork change and see-through full-card layout run as one command", () => {
  assert.ok(wantsCardEdit(request));
  const action = resolveCommand(request, plain);
  assert.match(action.artDirection!, /characters.*background/);
  const original = starter();
  const next = commandLayout(original, action, false);
  assert.equal(next.layers.filter((l) => l.kind === "photo").length, 1);
  const { x, y, w, h, opacity, cover } = next.layers[0];
  assert.deepEqual(
    { x, y, w, h, opacity, cover },
    { x: 0, y: 0, w: 1200, h: 800, opacity: 0.38, cover: true },
  );
  assert.deepEqual(warnings(next), []);
  assert.deepEqual(
    next.layers.filter((l) => l.kind === "text").map((l) => l.text),
    original.layers.filter((l) => l.kind === "text").map((l) => l.text),
  );
  assert.ok(next.layers.slice(1).every((l) => l.opacity === 1));
  assert.equal(original.layers[1].opacity, 1);
  const restored = resolveInvitationSnapshot({
    partyTheme: "Birthday",
    stored: { studio: next },
  });
  assert.deepEqual(restored.studio, studioSchema.parse(next));
});
test("opacity edits preserve a previous layout and do not request another image", () => {
  const base = commandLayout(starter(), resolveCommand(request, plain), false);
  const follow = resolveCommand("Make it less faint", {
    ...plain,
    opacity: 0.63,
  });
  assert.ok(!follow.artDirection);
  const next = commandLayout(base, follow, true);
  assert.equal(next.layers[0].opacity, 0.63);
  assert.equal(next.layers[0].cover, true);
  assert.deepEqual(next.layers.slice(1), base.layers.slice(1));
  assert.equal(
    explicitBackdrop(
      "Cover the entire invitation with the photo at 75% transparency",
    )?.opacity,
    0.25,
  );
  assert.equal(
    explicitBackdrop("Fill the whole card with the image at 40% opacity")
      ?.opacity,
    0.4,
  );
  base.layers[0].locked = true;
  assert.throws(() => commandLayout(base, follow, true), /Unlock/);
});
test("artwork requests can be independent of layout and questions never request generation", () => {
  const art = { ...plain, artDirection: "Move the scene to a forest." };
  assert.equal(
    resolveCommand("Replace the sky with trees", art).artDirection,
    art.artDirection,
  );
  for (const q of [
    "What if we change the characters and cover the whole card with the picture?",
    "Suggest focal points",
    "Do not change the picture",
  ])
    assert.ok(!resolveCommand(q, art).artDirection);
  assert.ok(
    !resolveCommand("Fill the whole card with the photo", plain).artDirection,
  );
  assert.equal(
    adviceSchema.safeParse({ ...plain, opacity: 1.2 }).success,
    false,
  );
});
test("full-card cover supersedes model photo geometry and keeps search on the picture picker", () => {
  assert.equal(wantsCardEdit("Find a character in purple"), false);
  const base = starter();
  const next = commandLayout(
    base,
    { ...plain, cover: true, changes: [{ index: 1, w: 1200 }] },
    true,
  );
  assert.equal(next.layers[0].cover, true);
  assert.ok(!next.layers.includes(base.layers[0]));
  assert.equal(next.layers.length, base.layers.length - 1);
});

test("literal opacity commands preview immediately while compound requests use vision", () => {
  assert.equal(opacityPreview("Make the opacity 53%")?.opacity, 0.53);
  assert.equal(
    opacityPreview("Set picture transparency to 65%")?.opacity,
    0.35,
  );
  for (const prompt of [
    "make opacity 20% and change the sky",
    "opacity 0%",
    "What is opacity 30%?",
    "opacity 120%",
  ])
    assert.equal(opacityPreview(prompt), undefined);
});

test("fit resets crop, keeps edits and places the picture behind the invitation", () => {
  const p = starter();
  Object.assign(p.layers[1], { zoom: 2, panX: 1, panY: -1, rotation: 30, stretch: true, opacity: 0.4, flip: true });
  const result = fitPictureToCard(p, 1, false);
  assert.deepEqual(result.layers[0], {
    ...p.layers[1], x: 0, y: 0, w: 1200, h: 800, cover: true, stretch: false,
    rotation: 0, zoom: 1, panX: 0, panY: 0, opacity: 1,
  });
  assert.deepEqual(result.layers.slice(1), p.layers.slice(2));
  assert.equal(p.layers[1].zoom, 2);
  assert.deepEqual(studioSchema.parse(result), result);
});

test("ink saver fits only the selected image on white and respects locks", () => {
  const p = starter();
  p.layers.push(layer("image"));
  const i = p.layers.length - 1;
  const result = fitPictureToCard(p, i, true);
  assert.equal(result.paper, "#ffffff");
  assert.equal(result.gradient, undefined);
  assert.equal(result.layers[0].opacity, 0.3);
  assert.deepEqual(result.layers.slice(1), p.layers.slice(0, i));
  assert.deepEqual(fitPictureToCard(result, 0, true), result);
  p.layers[i].locked = true;
  assert.equal(fitPictureToCard(p, i, true), p);
});

test("creative directions reach the invitation editor without a literal subject", () => {
  assert.ok(wantsCardEdit("Make it scary with your own AI takeover twist"));
  assert.ok(wantsCardEdit("Give Bluey a dreamlike twist"));
  assert.equal(wantsCardEdit("Find a picture of Bluey"), false);
});
