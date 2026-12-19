import test from "node:test";
import assert from "node:assert/strict";
import { layer, starter, studioSchema } from "./studio";
import { privateFreeLayout } from "./design-library";
test("templates retain variables and styling but drop any text, drawing or photo data specific to a party", () => {
  const p = starter();
  const src = "/api/facility/invitations/artwork/" + "a".repeat(64);
  p.layers.push(
    layer("image", { src }),
    layer("ink", { points: [[44, 55]] }),
    layer("text", { text: "Amy 555-1234" }),
  );
  p.layers[0].src = src;
  p.layers[0].text = "Private";
  const output = privateFreeLayout(p);
  assert.ok(studioSchema.safeParse(output).success);
  assert.match(JSON.stringify(output), /\{name\}/);
  assert.doesNotMatch(
    JSON.stringify(output),
    /artwork|points|Amy|Private|555-1234/,
  );
  assert.equal(p.layers[0].src, src);
});
