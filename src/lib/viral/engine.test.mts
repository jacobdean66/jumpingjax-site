import test from "node:test";
import assert from "node:assert/strict";
import { generate, score, learning } from "./engine.ts";

const item = {
  title: "Summer events in Greenwood",
  description: "Plan a family birthday!",
  url: "https://example.org",
  metrics: { views: 450, likes: 10, followers: 500 },
};
const settings = {
  business: "A",
  topics: ["balloons", "birthday parties"],
  location: "Greenwood",
  cta: "Check dates.",
  threshold: 85,
  revisions: 12,
};

test("missing and observed evidence stay distinct", () => {
  const value = score(item, settings, []);
  assert.equal(Object.keys(value.parts).length, 11);
  assert.equal(value.observed.views, 450);
  assert.ok(value.missing.includes("audio"));
  assert.ok(!value.missing.includes("likes"));
  assert.equal(value.parts["Visual quality"], 50);
  assert.ok(Object.values(value.parts).every((v) => v >= 0 && v <= 100));
  assert.equal(value.parts["Local customer relevance"], 85);
  assert.ok(value.total >= 0 && value.total <= 100);
  const before = {
    item: { ...item, metrics: { views: 100 } },
    created: new Date(Date.now() - 7200000).toISOString(),
  };
  assert.equal(
    Math.round(Number(score(item, settings, [before]).observed.viewsPerHour)),
    175,
  );
});

test("deduplicate outcomes and exclude missing bookings", () => {
  const a = {
    draft: { topic: "balloons", id: "a" },
    metrics: { views: 1000, bookings: 3 },
    score: { total: 75 },
  };
  const b = {
    ...a,
    draft: { topic: "birthday parties", id: "b" },
    metrics: { views: 10 },
  };
  assert.deepEqual(learning([a, a, b]), [
    {
      topic: "balloons",
      views: 1000,
      bookings: 3,
      n: 1,
      predicted: 75,
      bookingsPer1000: 3,
    },
  ]);
});

test("bounded revision, three model seats, never auto-approve", async (t) => {
  const models = new Set();
  t.mock.method(globalThis, "fetch", async (url: string, opts: RequestInit) => {
    assert.equal(url, "http://127.0.0.1:11434/api/generate");
    const request = JSON.parse(String(opts.body));
    assert.equal(request.options.num_gpu, 0);
    models.add(request.model);
    return Response.json({
      done: true,
      response: JSON.stringify({
        score: 55,
        reasoning: "Needs clarity",
        revisionInstructions: "Tighten hook",
      }),
    });
  });
  const draft = await generate(item, settings, []);
  assert.equal(models.size, 3);
  assert.equal(draft.compute.calls, 6);
  assert.equal(draft.grantsOwnerApproval, false);
  assert.equal(draft.topic, "birthday parties");
  assert.notEqual(draft.versions[0].draft.script, draft.script);
  assert.ok(!draft.script.includes(item.title));
});

test("outage preserves draft and stops revision", async (t) => {
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({ done: false }),
  );
  const draft = await generate(item, settings, []);
  assert.equal(draft.versions.length, 1);
  assert.equal(draft.reviews[0].score, null);
  assert.match(draft.status, /Incomplete/);
  assert.ok(draft.script.length);
});
