import { test } from "node:test";
import assert from "node:assert/strict";
import { mayGenerate, quickPalette, quickQuantity } from "./quick";
test("Print whole sheets and enforce the existing print limit", () => {
  for (let i = 1; i <= 200; i++) {
    const count = quickQuantity(String(i))!;
    assert.equal(count % 4, 0);
    assert.ok(count >= i && count < i + 4);
  }
  for (const s of ["", "0", "-1", "2.5", "201", "1e2", "abc"])
    assert.equal(quickQuantity(s), null);
});
test("Respect family and staff choices", () => {
  for (const saved of [
    { creationPreference: "office_generic" },
    { confirmedTheme: {} },
    { studio: {} },
    { approvedPrint: {} },
    { studioRevision: "saved", autoArtwork: true },
    { customHeadline: "Party" },
    { backDesign: {} },
  ])
    assert.equal(mayGenerate(saved), false);
  assert.ok(mayGenerate(null));
  assert.ok(mayGenerate({ autoArtwork: true, confirmedTheme: {} }));
  assert.equal(quickPalette(null), quickPalette("No preference"));
  assert.notEqual(quickPalette("Boy"), quickPalette("Girl"));
});
