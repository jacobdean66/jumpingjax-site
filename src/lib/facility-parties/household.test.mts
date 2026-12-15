import { test } from "node:test";
import assert from "node:assert/strict";
import { answerSchema, roster, type Reply } from "./household";
import { household } from "./household-store";
import type { FacilityPartyGuest } from "./check-in";
const g = {
  firstName: "Jean",
  lastName: "Smith",
  id: "a",
  role: "child",
  checkedInAt: null,
} as FacilityPartyGuest;
const a: Reply = {
  id: "p",
  decision: "attending",
  people: [
    { first: "Jean", last: "Smith", role: "child" },
    { first: "Kim", last: "Smith", role: "adult" },
  ],
  owner_hash: "s",
  dietary_notes: "nuts",
  birthday_message: "Hi!",
};
test("attendance and pending waivers reconcile across repeat replies, cancellation and arrival", () => {
  const links = [{ guest_id: g.id, owner_hash: a.owner_hash }];
  const family = roster([g], [a], links);
  assert.equal(family.pending.length, 1);
  assert.equal(family.confirmed.length, 1);
  assert.equal(family.notes[0].dietary, "nuts");
  for (const decision of ["maybe", "declined", "cancelled"] as const) {
    const decline = { ...a, decision };
    assert.equal(roster([g], [decline], links).confirmed.length, 0);
    assert.equal(roster([g], [decline], []).confirmed.length, 1);
    assert.equal(
      roster([{ ...g, checkedInAt: "today" }], [decline], links).confirmed
        .length,
      1,
    );
    assert.doesNotMatch(
      JSON.stringify(roster([g], [decline], links).notes),
      /nuts/,
    );
  }
  assert.equal(roster([], [a, a], []).pending.length, 2);
});
test("duplicate family entries and forged response ownership are rejected", () => {
  const fields = answerSchema.parse({
    decision: "attending",
    people: a.people,
    dietary_notes: "",
    birthday_message: "",
  });
  assert.equal(
    answerSchema.safeParse({
      ...fields,
      people: [a.people[0], { ...a.people[0], last: "SMITH" }],
    }).success,
    false,
  );
  assert.equal(
    answerSchema.safeParse({ ...fields, owner_hash: "other" }).success,
    false,
  );
  const req = new Request("https://example.com", {
    headers: { cookie: "jax-household-a=" + "a".repeat(64) },
  });
  assert.equal(household(req, "a").owner, household(req, "a").owner);
  assert.notEqual(household(req, "a").owner, household(req, "b").owner);
});
