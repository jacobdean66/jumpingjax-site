import { test } from "node:test";
import assert from "node:assert/strict";
import { businessProfiles, directory, updateDirectory } from "./market.ts";
import { identify } from "./sources.ts";
test("Greenwood directory is unique, in radius and links to public sources", () => {
  const rows = directory();
  assert.ok(rows.length >= 10);
  assert.equal(new Set(rows.map((b) => b.name)).size, rows.length);
  for (const b of rows) {
    assert.ok(b.miles >= 0 && b.miles <= 100);
    assert.equal(new URL(b.url).protocol, "https:");
    if (b.social) assert.ok(identify(b.social));
    assert.equal(updateDirectory([], b)[0].name, b.name);
  }
});
test("edits and restores retain notes without mutating defaults", () => {
  const b = directory()[0];
  const first = updateDirectory([], { ...b, notes: "Local", hidden: true });
  const next = updateDirectory(first, { ...first[0], hidden: false });
  assert.equal(directory(next)[0].notes, "Local");
  assert.equal(directory()[0].notes, undefined);
  assert.equal(next.length, 1);
  for (const value of [
    { url: "javascript:alert(1)" },
    { miles: 101 },
    { social: "https://example.com/fake" },
  ])
    assert.throws(() => updateDirectory([], { ...b, ...value }));
});

test("post browsing includes unscheduled, alternate and newly added profiles", () => {
  const profiles = businessProfiles();
  assert.ok(profiles.length > 5);
  assert.ok(profiles.some(profile => profile.urls.length > 1));
  const b = { ...directory()[0], id: "fixture", name: "Test", social: "https://instagram.com/example" };
  assert.ok(businessProfiles([b]).some(row => row.urls.includes(b.social)));
  assert.ok(!businessProfiles([{ ...b, hidden: true }]).some(row => row.urls.includes(b.social)));
});
