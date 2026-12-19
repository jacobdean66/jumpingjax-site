import test from "node:test";
import assert from "node:assert/strict";
import {
  centered,
  compensate,
  shiftLabel,
  printTransform,
} from "./print-adjustment";

test("corrections oppose the reported error, remain independent and stop at 5 mm", () => {
  const back = compensate(
    compensate(centered.back, "Too far left", 2),
    "Too low",
    0.5,
  );
  assert.equal(shiftLabel(back), "2 mm right, 0.5 mm up");
  assert.equal(shiftLabel(centered.front), "centered");
  assert.deepEqual(
    compensate(compensate(back, "Too far right", 2), "Too high", 0.5),
    centered.back,
  );
  assert.deepEqual(compensate({ x: 4, y: 0 }, "Too far left", 2), {
    x: 5,
    y: 0,
  });
  assert.deepEqual(compensate({ x: 0, y: -4 }, "Too low", 2), { x: 0, y: -5 });
  assert.equal(
    printTransform(back, true),
    "translate(2mm, -0.5mm) scale(0.95)",
  );
});
