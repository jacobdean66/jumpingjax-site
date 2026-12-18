import { test } from "node:test";
import assert from "node:assert/strict";
import { decision, requestSchema, type Control } from "./assist.ts";
const controls: Control[] = [
  { verb: "click", label: "Add item" },
  { verb: "fill", label: "Search inventory" },
  { verb: "select", label: "Type", choices: ["Slide", "Game"] },
  { verb: "fill", label: "Password" },
];
const review = (index: number, value = "") =>
  decision({ answer: "Review this", draft: { index, value } }, controls);
test("Only listed control indexes and valid operations can be proposed", () => {
  assert.equal(review(1).step?.index, 1);
  assert.equal(review(2, "blue").step?.value, "blue");
  assert.equal(review(3, "Slide").step?.index, 3);
  for (const fn of [
    () => review(0),
    () => review(5),
    () => review(1, "fill"),
    () => review(2, "line\nbreak"),
    () => review(3, "Unknown"),
    () => review(4, "value"),
  ])
    assert.throws(fn);
  assert.throws(() =>
    decision(
      { answer: "Test", draft: { index: 1, value: "", script: "unexpected" } },
      controls,
    ),
  );
});
test("Computer tasks exclude credentials and arbitrary image URLs", () => {
  const view = {
    goal: "Find the blue slide",
    context: "Inventory",
    previous: [],
    controls,
  };
  assert.ok(requestSchema.safeParse(view).success);
  for (const patch of [
    { goal: "Type my password" },
    { image: "https://example.com/image" },
    { previous: Array(9).fill("click") },
  ])
    assert.equal(requestSchema.safeParse({ ...view, ...patch }).success, false);
});
