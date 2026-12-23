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

import { generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { verifyCall } from "./calls.ts";

test("assistance grants cannot apply a booking, substitute a recipient or supply a link", () => {
  const keys = generateKeyPairSync("ed25519");
  const key = keys.publicKey.export({type:"spki",format:"pem"}).toString();
  function check(fields: object, now = 10000) {
    const payload = JSON.stringify({tenant:"jumping-jax",tool:"booking.return.assist.v1",
      call:"c".repeat(64),nonce:randomUUID(),expires:20000,...fields});
    return verifyCall({payload,signature:sign(null,Buffer.from(payload),keys.privateKey).toString("base64url")},now,key);
  }
  const draft = {action:"draft",revision:"a".repeat(64),patch:{time:"09:45"}};
  const text = {action:"text",consent:true,language:"en",offer:"b".repeat(64)};
  assert.equal(check(draft).action,"draft");
  assert.equal(check(text).action,"text");
  assert.throws(()=>check(text,21000));
  for (const bad of [{...text,consent:false},{...text,phone:"8645550100"},{...text,url:"https://example.invalid"},
    {...draft,action:"apply"},{...draft,patch:{total:0}},{...draft,patch:{time:"25:30"}},{...draft,patch:{note:"",address:"123 Test Street"}}]) {
    assert.throws(()=>check(bad));
  }
});
