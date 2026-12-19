import test from "node:test";
import assert from "node:assert/strict";
import { inspect, repair } from "./quality.ts";
import { invitationSnapshotFromChoice } from "./snapshot.ts";
import { starter, warnings } from "./studio.ts";
const card = {
  childName: "Test",
  childAge: "8",
  dateLabel: "2027-01-03",
  timeLabel: "2 PM",
  customerPhone: "555-0101",
  snapshot: invitationSnapshotFromChoice("Birthday"),
};
const o = {
  art: true,
  qr: true,
  small: false,
  clipped: false,
  margin: 0.04,
  overlap: false,
  resolution: 300,
  contrast: 5,
  text: "Test is turning 8! 2027-01-03 2 PM Jumping Jax 559 Beaudrot Rd, Greenwood, SC · 555-0101",
};
test("Inspector requires complete facts, readable QR, artwork and safe print layout", () => {
  const pass = inspect(card, card, o);
  assert.deepEqual(pass.errors, []);
  assert.equal(pass.ideas.length, 5);
  assert.equal(pass.vision, undefined);
  assert.ok(pass.score < 100);
  for (const change of [
    { art: false },
    { qr: false },
    { clipped: true },
    { overlap: true },
    { margin: -0.2 },
    { text: o.text.replace("turning 8", "turning 9") },
    { text: o.text.replace(card.dateLabel, "today") },
  ]) {
    const result = inspect(card, card, { ...o, ...change });
    assert.ok(result.errors.length > 0, JSON.stringify(change));
    assert.ok(result.score < pass.score);
  }
  assert.ok(inspect(card, { ...card, timeLabel: "6 PM" }, o).errors.length > 0);
});
test("Fix is a new layout and leaves the original intact", () => {
  const p = starter();
  p.layers[4].x = -400;
  assert.ok(warnings(p).length);
  assert.deepEqual(warnings(repair(p)!), []);
  assert.equal(p.layers[4].x, -400);
});
test("A wrong printed age cannot be hidden by another number on the card",()=>{
 assert.ok(inspect({...card,childAge:"2"},{...card,childAge:"2"},o).errors.some(e=>e.includes("age")));
});
