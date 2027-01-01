import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { after, test } from "node:test";
import {
  bookingsAccounts, bookingsDayData, coordinateNavigation, DisabledCustomerCommunications, DisabledPaymentLinks, NotEnabledError,
  storedDocuments, syntheticDocuments, type IntegrationRequest,
} from "./adapters";
import { effectiveSettings, readDispatchConfig } from "./config";
import { syntheticWorld } from "./synthetic";

// Any outbound request fails the run: these adapters must only write things down.
const previousFetch = globalThis.fetch;
let outboundCalls = 0;
globalThis.fetch = async (input) => {
  outboundCalls++;
  throw new Error(`Unexpected outbound request to ${String(input)}`);
};
after(() => {
  globalThis.fetch = previousFetch;
});

const settings = { simulated: true, communicationsEnabled: false, paymentLinksEnabled: false, trackingEnabled: false };
const world = syntheticWorld(Date.UTC(2027, 0, 15, 15), "2027-01-15", settings);
const job = world.jobs[0];

test("a customer message request is written down with sent=false and nothing leaves", async () => {
  const written: IntegrationRequest[] = [];
  const adapter = new DisabledCustomerCommunications(async (request) => void written.push(request));
  assert.equal(adapter.canSend, false);
  for (const commsKind of ["call", "text", "onTheWay", "etaUpdate", "deliveryConfirmation", "pickupReminder"] as const) {
    const outcome = await adapter.request({ id: `e1:${commsKind}`, date: world.date, jobId: job.id, commsKind, requestedBy: "Alex Rivera (demo)", at: 1 });
    assert.deepEqual(outcome, { sent: false, reason: "disabled" });
  }
  assert.equal(written.length, 6);
  assert.ok(written.every((entry) => entry.sent === false && entry.kind === "communication"));
  assert.doesNotMatch(JSON.stringify(written), /phone|email|@|\d{3}[- ]\d{4}/i);
  assert.equal(outboundCalls, 0);
});

test("a payment link request is written down with sent=false, no link and no card data", async () => {
  const written: IntegrationRequest[] = [];
  const adapter = new DisabledPaymentLinks(async (request) => void written.push(request));
  assert.equal(adapter.canSend, false);
  const outcome = await adapter.request({ id: "p1", date: world.date, jobId: job.id, orderRef: job.orderRef, balanceCents: 7500, requestedBy: "Alex Rivera (demo)", at: 1 });
  assert.deepEqual(outcome, { sent: false, reason: "disabled" });
  assert.deepEqual(written, [{
    id: "p1", kind: "paymentLink", date: "2027-01-15", jobId: "T-1001-delivery",
    detail: { orderRef: "T-1001", balanceCents: 7500, requestedBy: "Alex Rivera (demo)" }, at: 1, sent: false,
  }]);
  assert.doesNotMatch(JSON.stringify([written, outcome]), /https?:|card|cvc|pan\b/i);
  assert.equal(outboundCalls, 0);
});

test("navigation needs only the stop's coordinates", () => {
  assert.deepEqual(coordinateNavigation.destination(job), { lat: 34.2105, lon: -82.1402 });
});

test("synthetic documents are a generated sample; real documents, bookings and staff sign-in are not enabled", async () => {
  const document = await syntheticDocuments.agreement(job, world);
  assert.equal(document.contentType, "application/pdf");
  const text = Buffer.from(document.bytes).toString("latin1");
  assert.ok(text.startsWith("%PDF-1.4"));
  assert.match(text, /DEMO, not a real document/);
  // The cross-reference table points at each object.
  const offsets = [...text.matchAll(/^(\d{10}) 00000 n $/gm)].map((match) => Number(match[1]));
  assert.equal(offsets.length, 5);
  offsets.forEach((offset, index) => assert.ok(text.startsWith(`${index + 1} 0 obj`, offset)));
  assert.equal(Number(text.match(/startxref\n(\d+)/)![1]), text.indexOf("xref\n0 6"));

  await assert.rejects(() => storedDocuments.agreement(job, world), NotEnabledError);
  await assert.rejects(() => bookingsDayData.seed({ date: world.date, now: 1, settings }), /not enabled/);
  await assert.rejects(() => bookingsAccounts.verify("someone", "something"), /not enabled/);
  assert.equal(outboundCalls, 0);
});

test("switches default to off, and on still means off without a sending adapter", () => {
  const defaults = readDispatchConfig({});
  assert.deepEqual(defaults, {
    enabled: false, data: "synthetic", communicationsRequested: false, paymentLinksRequested: false, trackingEnabled: false,
    sessionTtlMs: 12 * 3600 * 1000, demoPassword: null, store: "supabase",
  });
  for (const value of ["1", "TRUE", "yes", "on", " true"]) {
    const config = readDispatchConfig({ DISPATCH_API_ENABLED: value, DISPATCH_COMMUNICATIONS_ENABLED: value, DISPATCH_PAYMENT_LINKS_ENABLED: value, DISPATCH_TRACKING_ENABLED: value });
    assert.deepEqual([config.enabled, config.communicationsRequested, config.paymentLinksRequested, config.trackingEnabled], [false, false, false, false], value);
  }
  const asked = readDispatchConfig({ DISPATCH_COMMUNICATIONS_ENABLED: "true", DISPATCH_PAYMENT_LINKS_ENABLED: "true" });
  assert.deepEqual(effectiveSettings(asked, { communicationsCanSend: false, paymentLinksCanSend: false }),
    { simulated: true, communicationsEnabled: false, paymentLinksEnabled: false, trackingEnabled: false });
  assert.equal(readDispatchConfig({ DISPATCH_API_STORE: "memory", NODE_ENV: "production" }).store, "supabase");
  assert.equal(readDispatchConfig({ DISPATCH_SESSION_HOURS: "500" }).sessionTtlMs, 24 * 3600 * 1000);
  assert.equal(readDispatchConfig({ DISPATCH_API_DATA: "anything" }).data, "synthetic");
});

test("the dispatch code names no provider and makes no outbound request of its own", () => {
  const folders = [new URL("./", import.meta.url), ...["session", "snapshot", "events", "media/[id]", "agreements/[orderRef]"]
    .map((name) => new URL(`../../app/api/dispatch/v1/${name}/`, import.meta.url))];
  let checked = 0;
  for (const folder of folders) {
    for (const name of readdirSync(folder)) {
      if (!name.endsWith(".ts")) continue;
      const source = readFileSync(new URL(name, folder), "utf8");
      checked++;
      assert.doesNotMatch(source, /from\s+["'][^"']*(resend|stripe|twilio|signalwire|openai|nodemailer|web-push|googleapis)[^"']*["']/i, name);
      assert.doesNotMatch(source, /\bfetch\s*\(|XMLHttpRequest|node:https?|api\.stripe|api\.resend|api\.twilio/i, name);
    }
  }
  assert.ok(checked >= 13, `checked ${checked} files`);
});
