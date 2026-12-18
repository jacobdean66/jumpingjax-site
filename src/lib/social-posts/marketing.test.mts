import { test } from "node:test";
import assert from "node:assert/strict";
import {
  adminNavigation,
  adminSearchEntries,
  searchAdminPages,
} from "../admin/navigation";
import {
  chooseProfile,
  quickProfiles,
  rankedBriefs,
  briefs,
  emptyFeedback,
  frameTime,
  shotPrompt,
} from "./marketing";
import { evaluateEditedPromptCompliance } from "./agents/agent-compliance-gate";
test("owner navigation consolidates campaigns and ads without granting employee access", () => {
  const items = adminNavigation("owner").groups.flatMap((g) => g.items);
  assert.equal(items.filter((x) => x.label === "Marketing Studio").length, 1);
  assert.ok(!items.some((x) => x.href === "/admin/ai-ads"));
  assert.equal(
    searchAdminPages(adminSearchEntries("owner"), "ai ads")[0].item.href,
    "/admin/social-posts",
  );
  assert.ok(
    !adminNavigation("employee")
      .groups.flatMap((g) => g.items)
      .some((x) => x.label === "Marketing Studio"),
  );
});
test("Jumping Jax briefs and all style instructions pass deterministic review", () => {
  for (const b of briefs) {
    for (const mode of quickProfiles) {
      const gate = evaluateEditedPromptCompliance({
        prompt: shotPrompt(b.text, mode),
        title: b.name,
        caption: "Visual directions",
        campaignId: b.campaign,
        posts: [],
      });
      assert.equal(gate.decision, "allow", b.name + " " + gate.summary);
    }
  }
});
test("pricing, timing and reference selection match each engine", () => {
  assert.equal(frameTime(0, 6), 0);
  assert.equal(frameTime(50, 6), 3);
  assert.equal(frameTime(100, 6), 5.95);
  assert.equal(
    chooseProfile("Economy", "Seedance 720p", 10, false).duration,
    5,
  );
  assert.equal(
    chooseProfile("Standard", "Kling Master", 5, false).estimate,
    0.3,
  );
  assert.equal(chooseProfile("Cinematic", "Wan Fast", 10, false).estimate, 2.8);
  assert.equal(
    chooseProfile("Advanced", "Wan Fast", 5, true).engine,
    "Nano Banana",
  );
});
test("confirmed results influence recommendations", () => {
  const x = {
    id: "ad",
    origin: "Quick Ad",
    kind: "video" as const,
    title: "Slide",
    campaign: "summer-water-slides",
  };
  assert.equal(
    rankedBriefs([x], { ad: { ...emptyFeedback, bookings: 3 } }, [])[0]
      .campaign,
    x.campaign,
  );
  assert.notEqual(
    rankedBriefs([x], { ad: { ...emptyFeedback, vote: -1 } }, [])[0].campaign,
    x.campaign,
  );
});
