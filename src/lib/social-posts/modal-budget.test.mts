import test from "node:test";
import assert from "node:assert/strict";
import { videoBudget } from "./modal-budget.ts";
const t = Date.parse("2026-12-16T12:00:00Z");
const controls = {
  cycle_start: "2026-12-01",
  expires: "2027-01-01",
  enabled: true,
  engines: ["wan"],
  allowance_cents: 1000,
  cap_cents: 1000,
  baseline_cents: 11,
  heartbeat: new Date(t).toISOString(),
};
test("trial reserves the margin, prior usage and every job", () => {
  assert.deepEqual(videoBudget(controls, [280], t), {
    limit: 1000,
    available: 409,
    engines: ["wan"],
  });
  assert.deepEqual(videoBudget(controls, [280, 280], t).engines, []);
  assert.deepEqual(
    videoBudget({ ...controls, cap_cents: 150 }, [], t).engines,
    [],
  );
});
test("stale, expired or disabled coordinators cannot show ready", () => {
  for (const patch of [
    { enabled: false },
    { heartbeat: null },
    { expires: "2026-12-16T12:59:00Z" },
    { cycle_start: "2026-12-17" },
  ]) {
    assert.deepEqual(videoBudget({ ...controls, ...patch }, [], t).engines, []);
  }
});
