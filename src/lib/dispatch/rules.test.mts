import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { applyEvent, parseEvent, RuleError, scopeFor } from "./rules";
import { syntheticWorld } from "./synthetic";
import type { DispatchEvent, World } from "./types";

// A synthetic day recorded from the phone app's own rules: every step's
// answer, the day at the end and what one driver may see of it.
type Step = { id: string; actorId: string; event: DispatchEvent; status: number; message: string | null };
const golden = JSON.parse(readFileSync(new URL("./fixtures/dispatch-rules-day.json", import.meta.url), "utf8")) as {
  start: World; steps: Step[]; end: World; driverView: World;
};

/** Exact for everything except numbers, which may differ by float rounding. */
function assertSame(actual: unknown, expected: unknown, path = "$") {
  if (typeof expected === "number") {
    assert.equal(typeof actual, "number", `${path}: expected a number`);
    const tolerance = Math.max(1e-6, Math.abs(expected) * 1e-9);
    assert.ok(Math.abs((actual as number) - expected) <= tolerance, `${path}: ${actual} is not ${expected}`);
  } else if (Array.isArray(expected)) {
    assert.ok(Array.isArray(actual), `${path}: expected a list`);
    assert.equal(actual.length, expected.length, `${path}: length`);
    expected.forEach((item, index) => assertSame(actual[index], item, `${path}[${index}]`));
  } else if (expected !== null && typeof expected === "object") {
    assert.ok(actual !== null && typeof actual === "object" && !Array.isArray(actual), `${path}: expected an object`);
    const present = (value: object) => Object.entries(value).filter(([, item]) => item !== undefined && item !== null).map(([key]) => key).sort();
    assert.deepEqual(present(actual), present(expected), `${path}: keys`);
    for (const key of present(expected)) assertSame((actual as Record<string, unknown>)[key], (expected as Record<string, unknown>)[key], `${path}.${key}`);
  } else {
    assert.equal(actual, expected, path);
  }
}

function replay() {
  let world = structuredClone(golden.start);
  const answers: Array<{ id: string; status: number; message: string | null }> = [];
  for (const step of golden.steps) {
    const actor = world.employees.find((person) => person.id === step.actorId);
    assert.ok(actor, `${step.id}: actor ${step.actorId}`);
    const event = parseEvent(step.event);
    assert.ok(event, `${step.id}: the event could not be read`);
    try {
      world = applyEvent(world, event, step.id, actor);
      answers.push({ id: step.id, status: 200, message: null });
    } catch (error) {
      if (!(error instanceof RuleError)) throw error;
      answers.push({ id: step.id, status: error.httpStatus, message: error.message });
    }
  }
  return { world, answers };
}

test("the golden day has 73 steps and every one gets the recorded answer", () => {
  assert.equal(golden.steps.length, 73);
  const { answers } = replay();
  const expected = golden.steps.map((step) => ({ id: step.id, status: step.status, message: step.status === 200 ? null : step.message }));
  assert.deepEqual(answers, expected);
});

test("the day after the golden steps equals the recorded end", () => {
  assertSame(replay().world, golden.end);
});

test("the recorded end, limited to driver Alex, equals the recorded driver view", () => {
  const { world } = replay();
  const alex = world.employees.find((person) => person.id === "driver:alex");
  assert.ok(alex);
  assertSame(scopeFor(world, alex), golden.driverView);
  assertSame(scopeFor(golden.end, alex), golden.driverView);
});

test("mileage counts only the drive itself, once per crew", () => {
  const { world } = replay();
  const trip = world.trips.find((candidate) => candidate.id === "v19");
  assert.ok(trip && trip.endedAt);
  // Two crew mates reported the same drive; the trip holds it once.
  const tracked = world.tracks.filter((track) => ["driver:alex", "driver:riley"].includes(track.employeeId));
  assert.equal(tracked.length, 2);
  for (const track of tracked) assertSame(track.meters, trip.meters, track.employeeId);
  assert.equal(trip.trackerId, "driver:alex");

  // Movement before setting off and after arriving joins no trip.
  const riley = world.employees.find((person) => person.id === "driver:riley")!;
  const fix = (at: number, lat: number) => ({ point: { lat, lon: -82.1304 }, accuracy: 10, at });
  const late = applyEvent(world, { type: "location.batch", at: trip.endedAt + 600_000, fixes: [fix(trip.endedAt + 300_000, 34.16), fix(trip.endedAt + 500_000, 34.17)] }, "after", riley);
  assertSame(late.trips, world.trips);
  assert.ok(late.tracks.find((track) => track.employeeId === "driver:riley")!.meters > trip.meters);
});

test("applying a change never modifies the day it was given", () => {
  const before = JSON.stringify(golden.start);
  const dana = golden.start.employees.find((person) => person.id === "dispatch:dana")!;
  const next = applyEvent(golden.start, { type: "dispatch.assign", at: 1, jobId: "T-1004-delivery", crewId: "crew-2" }, "k", dana);
  assert.equal(JSON.stringify(golden.start), before);
  assert.equal(next.jobs.find((job) => job.id === "T-1004-delivery")?.crewId, "crew-2");
});

test("the built-in synthetic day equals the golden start when made for the same moment", () => {
  assertSame(syntheticWorld(golden.start.generatedAt, golden.start.date, golden.start.settings), golden.start);
});

test("events that the phone's decoder would refuse cannot be read", () => {
  assert.equal(parseEvent({ type: "job.advance" }), null);
  assert.equal(parseEvent({ type: "job.fly", at: 1 }), null);
  assert.equal(parseEvent({ type: "job.advance", at: 1, status: "teleported" }), null);
  assert.equal(parseEvent({ type: "location.batch", at: 1, fixes: [{ point: { lat: 1 }, accuracy: 1, at: 1 }] }), null);
  assert.equal(parseEvent([]), null);
  assert.deepEqual(parseEvent({ type: "job.advance", at: 1, status: "loaded", jobId: null, extra: 1 }), { type: "job.advance", at: 1, status: "loaded" });
});
