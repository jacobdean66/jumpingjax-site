import { test } from "node:test";
import assert from "node:assert/strict";
import { evidence } from "./evidence.ts";
test("review records store measurements and findings without media or temporary provider URLs", () => {
  const analysis = {
    evidence: "Selected file",
    samples: 42,
    captionReview: "Hook",
    engagement: "Unknown",
    jumpingJax: "Party",
    audio: "Quiet",
    aiReview: { speech: "Sample" },
  };
  const result = evidence.parse({
    metrics: { comments: 0, views: 20, private: "omit" },
    analysis: { ...analysis, frames: ["private"], video: "private" },
    audio: "private",
  });
  assert.deepEqual(result, { analysis, metrics: { comments: 0, views: 20 } });
});
test("notes alone do not add measurements", () => {
  assert.deepEqual(evidence.parse({ description: "test" }), { metrics: {} });
  assert.throws(() => evidence.parse({ metrics: { likes: -4 } }));
});
