import assert from "node:assert/strict";
import { mock } from "node:test";
import test from "node:test";

// All transports, storage and claim RPCs are fakes. This suite is run with
// --experimental-test-module-mocks; it cannot reach providers or a database.
const claims = new Map<string, { token: string; slot: string; state: string; result: unknown }>();
let pages: string[] = [];
let providerCalls = 0;
let expiredCalls = 0;
let invalidEndpoint = "";
let missingPath = "";
const files = Array.from({ length: 205 }, (_, i) => ({ name: `${String(i).padStart(3,"0")}.json` }));
const fakeClient = {
  rpc: async (name: string, args: Record<string, string>) => {
    if (name === "list_scheduler_push_subscription_paths") {
      pages.push(args.p_after);
      return { data: files.filter(file => file.name > args.p_after).slice(0,100).map(file => file.name), error: null };
    }
    const key = `${args.p_kind}:${args.p_resource}`;
    if (name === "claim_scheduler_operation") {
      const existing = claims.get(key);
      if (existing) return { data: { claimed: false, state: existing.state, result: existing.result }, error: null };
      const row = { token: "token", slot: "slot", state: "preparing", result: null };
      claims.set(key, row); return { data: { claimed: true, ...row }, error: null };
    }
    const row = claims.get(key)!;
    if (args.p_action === "release") { claims.delete(key); return { data: true, error: null }; }
    row.state = args.p_action; row.result = args.p_result;
    return { data: true, error: null };
  },
  storage: { from: () => ({
    list: async (_prefix: string, options: { offset: number; limit: number }) => {
      pages.push(options.offset); return { data: files.slice(options.offset, options.offset + options.limit), error: null };
    },
    download: async (name: string) => name === missingPath
      ? { data: null, error: { statusCode: "404", message: "Object not found" } }
      : { data: new Blob([JSON.stringify({ endpoint: `https://push.invalid/${name}`, keys: { auth: "fake", p256dh: "fake" } })]), error: null },
    remove: async () => { expiredCalls++; return { error: null }; },
  }) },
};
mock.module(new URL("../supabase/admin.ts", import.meta.url).href, { namedExports: { createServiceRoleClient: () => fakeClient } });
mock.module("web-push", { defaultExport: {
  setVapidDetails() {},
  generateRequestDetails(subscription: { endpoint: string }) {
    if (invalidEndpoint && subscription.endpoint.endsWith(invalidEndpoint)) throw new Error("local invalid key");
    return {};
  },
  async sendNotification(subscription: { endpoint: string }) {
    providerCalls++;
    if (subscription.endpoint.endsWith("001.json")) throw { statusCode: 410 };
    if (subscription.endpoint.endsWith("002.json")) throw new Error("ambiguous timeout");
  },
} });
const { sendMorningBriefPush } = await import("../admin/morning-brief-push.ts");

test("morning brief paginates beyond 100, suppresses replays and isolates uncertain recipients", async () => {
  process.env.WEB_PUSH_VAPID_PUBLIC_KEY = "fixture-public";
  process.env.WEB_PUSH_VAPID_PRIVATE_KEY = "fixture-private";
  try {
    const first = await sendMorningBriefPush();
    assert.deepEqual(pages, ["", "099.json", "199.json"]);
    assert.equal(providerCalls, 205);
    assert.deepEqual(first, { ok: false, sent: 203, removed: 1, skipped: 0, uncertain: 1 });
    pages = [];
    const replay = await sendMorningBriefPush();
    assert.equal(providerCalls, 205);
    assert.equal(expiredCalls, 1);
    assert.deepEqual(replay, { ok: false, sent: 0, removed: 0, skipped: 204, uncertain: 1 });
  } finally {
    delete process.env.WEB_PUSH_VAPID_PUBLIC_KEY;
    delete process.env.WEB_PUSH_VAPID_PRIVATE_KEY;
  }
});

const reportingCore = await import("../analytics/google-reporting-core.ts");
const searchCore = await import("../analytics/search-console-core.ts");
const reports = new Map<string, unknown>();
let googleCalls = 0;
const report = (preset: string, search = false) => {
  googleCalls++;
  return { status: "connected", fetchedAt: new Date().toISOString(), ...reportingCore.googleReportingDates(preset, new Date(), search ? "America/Los_Angeles" : "America/New_York") };
};
mock.module("server-only", { namedExports: {} });
mock.module("next/headers", { namedExports: { cookies: async () => ({ get: () => undefined }) } });
mock.module(new URL("../analytics/google-reporting-core.ts", import.meta.url).href, { namedExports: {
  ...reportingCore, fetchGoogleAdsReport: async (input: { preset: string; beforeFetch?: () => Promise<void> }) => { await input.beforeFetch?.(); return report(input.preset); },
} });
mock.module(new URL("../analytics/search-console-core.ts", import.meta.url).href, { namedExports: {
  ...searchCore, fetchSearchConsoleReport: async (input: { preset: string; beforeFetch?: () => Promise<void> }) => { await input.beforeFetch?.(); return report(input.preset, true); },
} });
mock.module(new URL("../analytics/shared-google-store.ts", import.meta.url).href, { namedExports: {
  readGoogleReportingObject: async (path: string) => reports.get(path) || null,
  writeGoogleReportingObject: async (path: string, value: unknown) => { reports.set(path, value); },
  removeGoogleReportingObjects: async () => {},
} });
const { refreshScheduledGoogleReports, loadSharedGoogleReport } = await import("../analytics/shared-google-reporting.ts");

test("scheduled Google callers share all preset slots while interactive force refresh remains usable", async () => {
  process.env.GOOGLE_ADS_REFRESH_TOKEN = "fixture-token";
  process.env.GOOGLE_SEARCH_CONSOLE_REFRESH_TOKEN = "fixture-token";
  try {
    const count = reportingCore.GOOGLE_REPORTING_PRESETS.length * 2;
    const first = await refreshScheduledGoogleReports();
    assert.equal(first.length, count);
    assert.equal(googleCalls, count);
    assert.ok(first.every(value => value.status === "connected"));
    const replay = await refreshScheduledGoogleReports();
    assert.deepEqual(replay, first);
    assert.equal(googleCalls, count);
    await refreshScheduledGoogleReports({ interactive: true });
    assert.equal(googleCalls, count * 2);
    await loadSharedGoogleReport("ads", "today", { force: true });
    assert.equal(googleCalls, count * 2 + 1);
  } finally {
    delete process.env.GOOGLE_ADS_REFRESH_TOKEN;
    delete process.env.GOOGLE_SEARCH_CONSOLE_REFRESH_TOKEN;
  }
});


test("morning brief local Web Push validation can be repaired before transport", async () => {
  process.env.WEB_PUSH_VAPID_PUBLIC_KEY = "fixture-public";
  process.env.WEB_PUSH_VAPID_PRIVATE_KEY = "fixture-private";
  try {
    claims.clear();
    files.splice(0, files.length, { name: "003.json" });
    const before = providerCalls;
    invalidEndpoint = "003.json";
    await sendMorningBriefPush();
    assert.equal(providerCalls, before);
    invalidEndpoint = "";
    await sendMorningBriefPush();
    assert.equal(providerCalls, before + 1);
  } finally {
    invalidEndpoint = "";
    delete process.env.WEB_PUSH_VAPID_PUBLIC_KEY;
    delete process.env.WEB_PUSH_VAPID_PRIVATE_KEY;
  }
});


test("morning brief tolerates a known unsubscribe race while downloading captured paths", async () => {
  process.env.WEB_PUSH_VAPID_PUBLIC_KEY = "fixture-public";
  process.env.WEB_PUSH_VAPID_PRIVATE_KEY = "fixture-private";
  try {
    claims.clear();
    files.splice(0, files.length, { name: "003.json" }, { name: "004.json" });
    missingPath = "003.json";
    const before = providerCalls;
    const result = await sendMorningBriefPush();
    assert.equal(providerCalls, before + 1);
    assert.equal(result.sent, 1);
    assert.equal(result.ok, true);
  } finally {
    missingPath = "";
    delete process.env.WEB_PUSH_VAPID_PUBLIC_KEY;
    delete process.env.WEB_PUSH_VAPID_PRIVATE_KEY;
  }
});
