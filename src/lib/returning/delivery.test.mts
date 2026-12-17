import test from "node:test";
import assert from "node:assert/strict";
import { delivery } from "./bookings.ts";
import { depositDraft } from "../../app/admin/facility/DepositText.tsx";
import { SWIPESIMPLE_FACILITY_DEPOSIT_URL } from "../payments/swipesimple.ts";

test("delivery edits accept notes, withdrawal and local times only for a reviewed rental", () => {
  const valid = { action: "delivery", kind: "rental", id: "1", approved: true,
    revision: "a".repeat(64), time: "09:15", address: "100 Example Rd, Test SC 29649", note: "Side gate" };
  assert.ok(delivery.safeParse(valid).success);
  assert.ok(delivery.safeParse({...valid, time:"", address:"", note:""}).success);
  for (const patch of [{email:"a@example.org"}, {kind:"facility"}, {approved:false},
    {time:"25:30"}, {note:"x".repeat(501)}, {address:"short"}, {total:0}, {revision:""}]) {
    assert.equal(delivery.safeParse({...valid, ...patch}).success, false);
  }
});

test("only unpaid future pending parties with valid numbers get the fixed deposit draft", () => {
  const party = {status:"pending", startTime:"2099-01-01T12:00:00Z", total:200,
    phone:"(864) 555-0123", depositPaidOverride:null, paymentEntries:[]};
  const draft = depositDraft(party)!;
  assert.equal(draft.to, "+18645550123");
  assert.ok(draft.message.includes("$50"));
  assert.ok(draft.message.endsWith(SWIPESIMPLE_FACILITY_DEPOSIT_URL));
  for (const patch of [{phone:"invalid"}, {depositPaidOverride:true}, {status:"cancelled"},
    {status:"confirmed"}, {total:0}, {total:null}, {startTime:"2020-01-01"}]) {
    assert.equal(depositDraft({...party, ...patch}), null);
  }
  for (const status of ["posted","needs_review"]) {
    assert.equal(depositDraft({...party, paymentEntries:[{status} as never]}), null);
  }
});
