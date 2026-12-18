import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { directory, navigation, editor, list, searchPages } from "./pages.ts";
test("owner directions cover dictated add, edit and the follow-up with no visible buttons", () => {
  for (const q of [
    "Where is the ad and edit inventory page?",
    "Am I able to add inventory myself?",
    "I don’t see anything to click",
  ]) {
    const r = navigation("owner", q, ["Can I add inventory?"]);
    assert.match(r.direct!, /Add New Item.*Save Item/s);
    if (q.includes("edit")) assert.match(r.direct!, /View info/);
    assert.deepEqual(
      r.links.slice(0, 2).map((p) => p.href),
      [editor, list],
    );
  }
  assert.equal(
    navigation("owner", "Why is this inventory item still showing?").direct,
    undefined,
  );
  assert.ok(
    searchPages("owner", "add inventory").some((p) => p.href === editor),
  );
});
test("no restricted actions for employees, including restored answers", () => {
  const r = navigation(
    "employee",
    "Can I add inventory?",
    [],
    "Open Add New Item and Staff Access",
  );
  assert.match(r.direct!, /Only an owner/);
  assert.ok(!r.links.some((p) => /inventory|staff/.test(p.href)));
});
test("dashboard links resolve to pages, and the coaching directory agrees", () => {
  const groups: Record<string, string[]> = {};
  for (const p of directory("owner")) {
    assert.ok(
      existsSync("src/app" + p.href.split(/[?#]/)[0] + "/page.tsx"),
      p.href,
    );
    (groups[p.group] ??= []).push(p.label);
  }
  const source = readFileSync(
    "tools/permanent-agent-gateway/phone-pages.mjs",
    "utf8",
  );
  assert.deepEqual(
    JSON.parse(
      source.split("export const phonePages = ")[1].trim().slice(0, -1),
    ),
    groups,
  );
  for (const [q, path] of [
    ["Where do I print invitations?", "/admin/front-desk/invitations"],
    ["Where is invoice history?", "/admin/invoices/history"],
    ["Where can I sign a waiver?", "/waiver"],
    ["where are staff permissions", "/admin/staff"],
  ]) {
    assert.ok(
      navigation("owner", q).links.some((p) => p.href === path),
      q,
    );
  }
});
