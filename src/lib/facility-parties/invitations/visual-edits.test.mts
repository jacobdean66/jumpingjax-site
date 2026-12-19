import test from "node:test";
import assert from "node:assert/strict";
import { adviceSchema, correctionRequestSchema } from "./correction";
import { starter } from "./studio";
import { previewEdits, layoutContext, focusPhoto } from "./visual-edits";

test("the assistant receives layer roles without private text or image paths", () => {
  const p = starter();
  p.layers[3].text = "Private party contact";
  p.layers[1].src = "/api/facility/invitations/artwork/" + "a".repeat(64);
  const layout = layoutContext(p, 4);
  assert.match(layout, /"field":"name"/);
  assert.doesNotMatch(layout, /Private|artwork|aaaaaa/);
  assert.equal(
    correctionRequestSchema.safeParse({
      message: "2",
      assistant: { theme: "Royal", history: [], layout },
    }).success,
    true,
  );
  assert.equal(
    correctionRequestSchema.safeParse({ message: "Hi" }).success,
    false,
  );
});
test("visual edits are bounded, reversible previews without QR or field replacements", () => {
  const p = starter(),
    advice = adviceSchema.parse({
      reply: "Try green",
      changes: [{ index: 4, fill: "#117755" }],
      paper: "#ffffff",
    });
  const next = previewEdits(p, advice);
  assert.equal(next.layers[4].fill, "#117755");
  assert.notEqual(p.layers[4].fill, next.layers[4].fill);
  assert.throws(() =>
    previewEdits(p, {
      ...advice,
      changes: [{ index: 4, text: "Different guest" }],
    }),
  );
  assert.throws(() =>
    adviceSchema.parse({
      reply: "try",
      changes: [{ index: 4, src: "https://other.invalid" }],
    }),
  );
  p.layers[4].locked = true;
  assert.throws(() => previewEdits(p, advice));
});
test("focus suggestions pan toward the subject accounting for letterboxing", () => {
  const l = starter().layers[1],
    point = {
      subject: "left figure",
      reason: "purple hair",
      zoom: 2,
      x: 0.25,
      y: 0.75,
    };
  const next = focusPhoto(l, point, 2);
  assert.equal(next.panX, 1);
  assert.equal(next.panY, -0.5);
  assert.equal(l.zoom, 1);
  assert.throws(() =>
    adviceSchema.parse({ reply: "Try", suggestions: [{ ...point, x: 2 }] }),
  );
});
