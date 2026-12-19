import test from "node:test";
import assert from "node:assert/strict";
import { sheetSize } from "./print-size.ts";
import { invitationSnapshotFromChoice } from "./snapshot.ts";
import { starter } from "./studio.ts";

test("The print inspector uses each paper's card dimensions and includes bleed only while rendering", () => {
  const generic = invitationSnapshotFromChoice("Birthday");
  const letter = sheetSize(generic, "letter");
  assert.equal(letter.trimWidth, 5.5);
  assert.equal(letter.trimHeight, 4.25);
  assert.equal(letter.cardWidth, 5.5625);
  assert.equal(letter.cardHeight, 4.3125);
  const custom = {
    ...generic,
    studio: starter(),
    confirmedTheme: {
      id: "confirmed",
      label: "Birthday",
      description: "A festive cake",
      originalQuery: "Birthday",
      imageUrl: "https://example.com/image",
      sourceUrl: "https://example.com/art",
      imagePath: "/api/facility/invitations/artwork/" + "a".repeat(64),
      confirmedAt: "2026-01-01T00:00:00Z",
    },
  };
  for (const paper of ["letter", "legal"] as const) {
    const size = sheetSize(custom, paper);
    assert.deepEqual(
      [size.cardWidth, size.cardHeight],
      paper === "letter" ? [5.1875, 3.9375] : [6, 4],
    );
    assert.ok(2 * size.cardWidth <= size.pageWidth - 2 * size.safeMargin);
    assert.ok(2 * size.cardHeight <= size.pageHeight - 2 * size.safeMargin);
  }
});
