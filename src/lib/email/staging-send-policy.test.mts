import assert from "node:assert/strict";
import test from "node:test";
import { createClient } from "@supabase/supabase-js";
import { sendDurableBookingEmail } from "@/lib/bookings/durable-email";
import { sendBookingOperationalAlert } from "@/lib/bookings/operational-alert";
import { outboundEmailKey } from "./staging-send-policy";

test("staging mail defaults to deny and rejects real owner recipients", () => {
  const env = { JUMPINGJAX_STAGING_SITE_URL: "https://jjx-staging.185.183.52.5.sslip.io",
    RESEND_API_KEY: "production-key", JJX_STAGING_RESEND_API_KEY: "staging-key" };
  assert.equal(outboundEmailKey("sink@example.invalid", env), null);
  assert.equal(outboundEmailKey("jacobdean1166@gmail.com", { ...env, JJX_STAGING_EMAIL_ALLOWLIST: "jacobdean1166@gmail.com" }), null);
  assert.equal(outboundEmailKey("karen.mcclain.jumpingjaxllc@gmail.com", { ...env, JJX_STAGING_EMAIL_ALLOWLIST: "karen.mcclain.jumpingjaxllc@gmail.com" }), null);
  assert.equal(outboundEmailKey("sink@example.invalid", { ...env, JJX_STAGING_EMAIL_ALLOWLIST: "sink@example.invalid" }), "staging-key");
  assert.equal(outboundEmailKey("sink@example.invalid", { ...env, JJX_STAGING_EMAIL_ALLOWLIST: "sink@example.invalid", JJX_STAGING_RESEND_API_KEY: "production-key" }), null);
  assert.equal(outboundEmailKey("customer@example.com", { RESEND_API_KEY: "production-key" }), null);
  assert.equal(outboundEmailKey("customer@example.com", { RESEND_API_KEY: "production-key", VERCEL_ENV: "production", NEXT_PUBLIC_SITE_URL: "https://jumpingjaxllc.com" }), "production-key");
});

test("staging booking and operational alert cannot call Resend or write outbox by default", async context => {
  const previous = Object.fromEntries(["JUMPINGJAX_STAGING_SITE_URL", "JJX_STAGING_EMAIL_ALLOWLIST", "JJX_STAGING_RESEND_API_KEY", "RESEND_API_KEY", "NEXT_PUBLIC_SITE_URL", "VERCEL_ENV"].map(key => [key, process.env[key]]));
  process.env.JUMPINGJAX_STAGING_SITE_URL = "https://jjx-staging.185.183.52.5.sslip.io";
  process.env.JJX_STAGING_EMAIL_ALLOWLIST = "";
  process.env.JJX_STAGING_RESEND_API_KEY = "staging-key";
  process.env.RESEND_API_KEY = "production-key";
  delete process.env.NEXT_PUBLIC_SITE_URL;
  delete process.env.VERCEL_ENV;
  context.mock.method(globalThis, "fetch", () => { throw new Error("no outbound request permitted"); });
  try {
    const result = await sendDurableBookingEmail({ supabase: createClient("https://disposable.supabase.co", "test-key"), messageKey: "synthetic", kind: "rental", bookingId: "synthetic", purpose: "initial_customer_receipt", to: "customer@example.com", subject: "test", text: "test" });
    assert.equal(result.error?.code, "staging_email_suppressed");
    assert.equal(await sendBookingOperationalAlert({ kind: "rental", bookingId: "synthetic", step: "owner_notification", safeErrorClass: "synthetic" }), false);
    delete process.env.JUMPINGJAX_STAGING_SITE_URL;
    const ambiguous = await sendDurableBookingEmail({ supabase: createClient("https://disposable.supabase.co", "test-key"), messageKey: "synthetic-ambiguous", kind: "rental", bookingId: "synthetic", purpose: "initial_customer_receipt", to: "customer@example.com", subject: "test", text: "test" });
    assert.equal(ambiguous.error?.code, "staging_email_suppressed");
    assert.equal(await sendBookingOperationalAlert({ kind: "rental", bookingId: "synthetic", step: "owner_notification", safeErrorClass: "synthetic" }), false);
  } finally {
    for (const [key, value] of Object.entries(previous)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
  }
});

test("an approved sink uses only the staging provider key", async context => {
  const keys = ["JUMPINGJAX_STAGING_SITE_URL", "JJX_STAGING_EMAIL_ALLOWLIST", "JJX_STAGING_RESEND_API_KEY", "RESEND_API_KEY"];
  const previous = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  process.env.JUMPINGJAX_STAGING_SITE_URL = "https://jjx-staging.185.183.52.5.sslip.io";
  process.env.JJX_STAGING_EMAIL_ALLOWLIST = "sink@example.invalid";
  process.env.JJX_STAGING_RESEND_API_KEY = "staging-key";
  process.env.RESEND_API_KEY = "production-key";
  let stored: Record<string, unknown> | undefined;
  let providerCalls = 0;
  context.mock.method(globalThis, "fetch", async (source: string | Request, init?: RequestInit) => {
    const request = new Request(source, init);
    const url = new URL(request.url);
    if (url.hostname === "api.resend.com") {
      providerCalls++;
      assert.equal(request.headers.get("authorization"), "Bearer staging-key");
      assert.equal((await request.json()).to, "sink@example.invalid");
      return Response.json({ id: "synthetic-message" });
    }
    assert.equal(url.hostname, "disposable.supabase.co");
    if (request.method === "POST") { stored = { ...await request.json(), status: "pending" }; return new Response(null, { status: 201 }); }
    if (request.method === "PATCH") { Object.assign(stored!, await request.json()); return new Response(null, { status: 204 }); }
    return Response.json(stored);
  });
  try {
    const result = await sendDurableBookingEmail({ supabase: createClient("https://disposable.supabase.co", "test-key"), messageKey: "synthetic-sink", kind: "rental", bookingId: "synthetic", purpose: "initial_customer_receipt", to: "sink@example.invalid", subject: "test", text: "test" });
    assert.equal(result.error, null);
    assert.equal(providerCalls, 1);
  } finally {
    for (const [key, value] of Object.entries(previous)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
  }
});
