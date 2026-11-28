import assert from "node:assert/strict";
import test from "node:test";
import { prepareDocument, sendReviewedDocument, verifyDocumentProposal, type VerifiedDocument } from "./document-workflow";
const secret = "synthetic-secret-for-document-tests";
function fixture(): VerifiedDocument {
  return {
    reference: { kind: "rental", bookingId: "test-booking", document: "invoice" },
    customerName: "Test Customer", customerEmail: "customer@example.com",
    label: "JJ-TEST", reviewUrl: "https://jumpingjaxllc.com/admin/invoices/rental/test-booking",
    subject: "Test invoice", text: "Synthetic invoice total $25, paid $10, balance $15.",
    verification: { total: 25, paid: 10, balance: 15 },
  };
}
test("default and alternate recipients preserve booking email and require confirmation", async () => {
  const document = fixture();
  assert.equal(prepareDocument(document, undefined, secret).recipient, "customer@example.com");
  const proposal = prepareDocument(document, "alternate@example.com", secret);
  const captured: unknown[] = [];
  const send = async (input: unknown) => { captured.push(input); };
  await assert.rejects(sendReviewedDocument({ confirmation: proposal.confirmation, confirmed: false, enabled: true, secret, load: async () => document, send }));
  const receipt = await sendReviewedDocument({ confirmation: proposal.confirmation, confirmed: true, enabled: true, secret, load: async () => document, send });
  assert.equal(receipt.recipient, "alternate@example.com");
  assert.equal(document.customerEmail, "customer@example.com");
  assert.equal(captured.length, 1);
});
test("changed invoice, payments or recipient cannot reuse approval", async () => {
  const document = fixture();
  const proposal = prepareDocument(document, undefined, secret);
  let calls = 0;
  await assert.rejects(sendReviewedDocument({
    confirmation: proposal.confirmation, confirmed: true, enabled: true, secret,
    load: async () => ({ ...document, verification: { total: 25, paid: 25, balance: 0 } }),
    send: async () => { calls++; },
  }), /changed/);
  assert.equal(calls, 0);
  const parts = proposal.confirmation.split(".");
  const body = JSON.parse(Buffer.from(parts[0], "base64url").toString());
  body.recipient = "attacker@example.com";
  assert.throws(() => verifyDocumentProposal(Buffer.from(JSON.stringify(body)).toString("base64url") + "." + parts[1], secret));
});
test("release gate, expiry, mailbox validation and stable retry identity", async () => {
  const document = fixture();
  const proposal = prepareDocument(document, undefined, secret);
  assert.throws(() => prepareDocument(document, "one@example.com,two@example.com", secret));
  assert.throws(() => verifyDocumentProposal(proposal.confirmation, secret, Date.now() + 300_001), /expired/);
  await assert.rejects(sendReviewedDocument({
    confirmation: proposal.confirmation, confirmed: true, enabled: false, secret,
    load: async () => { throw Error("must not load"); }, send: async () => { throw Error("must not send"); },
  }), /release/);
  const keys = new Set<string>();
  const send = async (input: { messageKey: string }) => { keys.add(input.messageKey); };
  for (let i = 0; i < 2; i++) await sendReviewedDocument({
    confirmation: proposal.confirmation, confirmed: true, enabled: true, secret,
    load: async () => document, send,
  });
  assert.equal(keys.size, 1);
});
test("both booking kinds and agreement copies use the same review boundary", async () => {
  for (const kind of ["rental", "facility"] as const) {
    const document = { ...fixture(), reference: { kind, bookingId: "past-booking", document: "agreement" as const, agreementId: "signed-copy" } };
    const proposal = prepareDocument(document, "requested@example.com", secret);
    let captured = "";
    await sendReviewedDocument({
      confirmation: proposal.confirmation, confirmed: true, enabled: true, secret,
      load: async () => document, send: async ({ recipient }) => { captured = recipient; },
    });
    assert.equal(captured, "requested@example.com");
  }
});
