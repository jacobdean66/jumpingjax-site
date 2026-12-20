import assert from "node:assert/strict";
import test from "node:test";
import { navigationFault, inspectNavigation } from "./navigation-repair";
import { allowedTaskRepairPath } from "../../../scripts/code-repairs/policy.mjs";

test("recognizes symptoms and follow-ups without a coding command", () => {
  const report = "Why can we not open multiple tabs of the admin website and why are we redirected to the home page when reopening a page?";
  for (const q of [report, "Just clicking any open tab, the screen automatically goes back to the Front Desk Screen.",
    "Printing a receipt opens the home page", "Cannot open a second tab", "The page keeps returning to home when I re-enter a tab"])
    assert.ok(navigationFault(q), q);
  assert.ok(navigationFault("fix it", report));
  for (const q of ["Open Front Desk in another tab", "How do I print a receipt?", "It no longer goes back home when switching tabs", "fix it", "Can I add inventory myself?"])
    assert.equal(navigationFault(q), false, q);
});
test("reads mounted components, identifies both failure modes and prepares only a review", async () => {
  const review = await inspectNavigation(async (tool, args) => {
    if (tool === "repository_search") return {matches:[{snippets:[{text:'rel="noreferrer"'}]}]};
    assert.equal(tool,"repository_read");
    const path = (args as {path:string}).path;
    if(path.endsWith("layout.tsx")) return {text:'import { Resume } from "./Resume"; return <Resume />'};
    if(path.endsWith("Resume.tsx")) return {text:'visibilitychange showModal() show(true) if (!document.referrer) router.replace("/admin")'};
    return {text:"navigate-existing"};
  });
  assert.match(review.diagnosis,/visibility change/);
  assert.match(review.diagnosis,/print link omits/);
  assert.ok(allowedTaskRepairPath("src/app/admin/Resume.tsx", review.repair.pagePath));
  assert.match(review.repair.description,/Resume.tsx/);
});
test("does not claim the old cause when fixed or source is missing", async () => {
  const current = await inspectNavigation(async () => ({text:'start_url: "/admin", client_mode: "focus-existing"'}));
  assert.match(current.diagnosis,/requests focus/);
  const missing = await inspectNavigation(async () => ({error:"unavailable"}));
  assert.match(missing.diagnosis,/could not confirm/);
});
