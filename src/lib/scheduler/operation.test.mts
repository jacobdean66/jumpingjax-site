import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { runScheduledOperation, type OperationStore } from "./operation.ts";

const migration = readFileSync(new URL("../../../supabase/migrations/20261211040000_scheduler_operation_claims.sql", import.meta.url), "utf8");
async function fixture() {
  const db = new PGlite();
  await db.exec("create role anon; create role authenticated; create role service_role bypassrls; create schema storage; create table storage.objects(bucket_id text,name text);");
  await db.exec(migration);
  const store: OperationStore = {
    async claim(kind, resource) {
      return (await db.query<{ value: never }>("select claim_scheduler_operation($1,$2) as value", [kind, resource])).rows[0].value;
    },
    async transition(kind, resource, slot, token, action, result = null) {
      return (await db.query<{ value: boolean }>("select transition_scheduler_operation($1,$2,$3,$4::uuid,$5,$6::jsonb) as value", [kind, resource, slot, token, action, JSON.stringify(result)])).rows[0].value;
    },
  };
  return { db, store };
}

test("same report slot and recipient deduplicate concurrent callers and return stored result", async () => {
  const { db, store } = await fixture();
  try {
    let calls = 0;
    for (const kind of ["google-reporting", "morning-brief"] as const) {
      const results = await Promise.all(Array.from({ length: 10 }, () => runScheduledOperation(kind, "recipient-or-report", async start => {
        await start(); calls += 1; return { status: "connected", count: calls };
      }, store)));
      assert.equal(results.filter(result => result.state === "completed").length >= 1, true);
      const replay = await runScheduledOperation(kind, "recipient-or-report", async () => { throw new Error("must not run"); }, store);
      assert.equal(replay.state, "completed");
      assert.equal(replay.result?.status, "connected");
    }
    assert.equal(calls, 2);
    await runScheduledOperation("morning-brief", "other-recipient", async start => { await start(); calls++; return {}; }, store);
    assert.equal(calls, 3);
  } finally { await db.close(); }
});

test("expired preparation can retry; stale token cannot cross transport fence or finalize", async () => {
  const { db, store } = await fixture();
  try {
    const first = await store.claim("morning-brief", "a"); assert.ok(first.claimed);
    await db.exec("update scheduler_operation_claims set lease_until=now()-interval '1 second'");
    const second = await store.claim("morning-brief", "a"); assert.ok(second.claimed);
    assert.notEqual(first.token, second.token);
    assert.equal(await store.transition("morning-brief", "a", first.slot, first.token, "start"), false);
    assert.equal(await store.transition("morning-brief", "a", second.slot, second.token, "start"), true);
    assert.equal(await store.transition("morning-brief", "a", first.slot, first.token, "completed", {}), false);
    await db.exec("update scheduler_operation_claims set lease_until=now()-interval '3 days'");
    const blocked = await store.claim("morning-brief", "a"); assert.equal(blocked.claimed, false);
    if (!blocked.claimed) assert.equal(blocked.state, "started");
  } finally { await db.close(); }
});

test("pretransport errors retry within bounded preparation budget", async () => {
  const { db, store } = await fixture();
  try {
    let calls = 0;
    for (let attempt = 0; attempt < 3; attempt++) {
      await assert.rejects(runScheduledOperation("google-reporting", "ads/today", async () => { calls++; throw new Error("configuration unavailable"); }, store), /configuration/);
    }
    const result = await runScheduledOperation("google-reporting", "ads/today", async () => { calls++; return {}; }, store);
    assert.equal(result.state, "preparing"); assert.equal(calls, 3);
    const independent = await runScheduledOperation("google-reporting", "ads/yesterday", async start => { await start(); return 1; }, store);
    assert.equal(independent.result, 1);
  } finally { await db.close(); }
});

test("provider uncertainty and lost completion acknowledgements cannot resend", async () => {
  const { db, store } = await fixture();
  try {
    let calls = 0;
    await assert.rejects(runScheduledOperation("morning-brief", "timeout", async start => { await start(); calls++; throw new Error("provider timeout after accept"); }, store));
    const lostCompletion: OperationStore = { ...store, async transition(...args) {
      const value = await store.transition(...args);
      if (args[4] === "completed") throw new Error("completion acknowledgement lost");
      return value;
    } };
    await assert.rejects(runScheduledOperation("morning-brief", "ack", async start => { await start(); calls++; return { sent: true }; }, lostCompletion));
    for (const resource of ["timeout", "ack"]) {
      await runScheduledOperation("morning-brief", resource, async () => { calls++; throw new Error("duplicate send"); }, store);
    }
    assert.equal(calls, 2);
    assert.equal((await db.query<{ state: string }>("select state from scheduler_operation_claims where resource='timeout'")).rows[0].state, "uncertain");
  } finally { await db.close(); }
});

test("lost start acknowledgement fails closed and never calls provider", async () => {
  const { db, store } = await fixture();
  try {
    let calls = 0;
    const lostStart: OperationStore = { ...store, async transition(...args) {
      const value = await store.transition(...args);
      if (args[4] === "start") throw new Error("start acknowledgement lost");
      return value;
    } };
    await assert.rejects(runScheduledOperation("morning-brief", "a", async start => { await start(); calls++; return {}; }, lostStart));
    await runScheduledOperation("morning-brief", "a", async () => { calls++; return {}; }, store);
    assert.equal(calls, 0);
  } finally { await db.close(); }
});

test("old slots and old report cache cannot defeat the current slot; roles are restricted", async () => {
  const { db, store } = await fixture();
  try {
    await db.exec("insert into scheduler_operation_claims(kind,resource,slot,state,lease_until) values ('morning-brief','a','2000-01-01','uncertain',now())");
    let calls = 0;
    await runScheduledOperation("morning-brief", "a", async start => { await start(); calls++; return {}; }, store);
    assert.equal(calls, 1);
    for (const role of ["anon", "authenticated"]) {
      await db.exec(`set role ${role}`);
      await assert.rejects(db.exec("select claim_scheduler_operation('morning-brief','b')"), /permission denied/);
      await assert.rejects(db.exec("select * from scheduler_operation_claims"), /permission denied/);
      await assert.rejects(db.exec("select scheduler_operation_slot('morning-brief')"), /permission denied/);
      await db.exec("reset role");
    }
    const grants = await db.query<{ privilege_type: string }>("select privilege_type from information_schema.routine_privileges where routine_name in ('claim_scheduler_operation','transition_scheduler_operation','scheduler_operation_slot') and grantee='PUBLIC'");
    assert.equal(grants.rows.length, 0);
    await db.exec("set role service_role");
    assert.ok((await db.query("select claim_scheduler_operation('morning-brief','service')")).rows.length);
  } finally { await db.close(); }
});

test("Google local validation stays retryable without any provider transport", async () => {
  const { fetchGoogleAdsReport, googleReportingConfig } = await import("../analytics/google-reporting-core.ts");
  const { fetchSearchConsoleReport } = await import("../analytics/search-console-core.ts");
  const { db, store } = await fixture();
  try {
    let transports = 0;
    const fetcher: typeof fetch = async () => { transports++; throw new Error("offline fixture forbids transport"); };
    const config = googleReportingConfig({});
    for (const [resource, fetchReport] of [["ads/today", fetchGoogleAdsReport], ["search_console/today", fetchSearchConsoleReport]] as const) {
      for (let attempt = 0; attempt < 2; attempt++) {
        const result = await runScheduledOperation("google-reporting", resource, start => fetchReport({ config, refreshToken: "", beforeFetch: start, fetcher }), store);
        assert.equal(result.state, "not_started");
        assert.equal(result.result?.status, "not_connected");
      }
      const retry = await store.claim("google-reporting", resource);
      assert.equal(retry.claimed, true);
    }
    const invalid = await runScheduledOperation("google-reporting", "invalid-login", start => fetchGoogleAdsReport({
      config: { ...config, oauthReady: true, loginCustomerId: "invalid" }, refreshToken: "fixture", beforeFetch: start, fetcher,
    }), store);
    assert.equal(invalid.state, "not_started");
    assert.equal(invalid.result?.status, "unavailable");
    assert.equal(transports, 0);
  } finally { await db.close(); }
});

test("push storage keyset paging survives deletion of earlier paths and exposes old subscriptions", async () => {
  const { db } = await fixture();
  try {
    await db.exec("insert into storage.objects(bucket_id,name) select 'admin-push-subscriptions', lpad(i::text,3,'0')||'.json' from generate_series(0,204) i; insert into storage.objects values ('unrelated-bucket','private.json')");
    const page = async (after = "") => (await db.query<{ paths: string[] }>("select list_scheduler_push_subscription_paths($1) as paths", [after])).rows[0].paths;
    const first = await page();
    assert.equal(first.length, 100);
    await db.exec("delete from storage.objects where name in ('000.json','001.json','002.json')");
    const second = await page(first.at(-1)!);
    const third = await page(second.at(-1)!);
    assert.deepEqual([...first,...second,...third], Array.from({ length: 205 }, (_, i) => `${String(i).padStart(3,"0")}.json`));
    for (const role of ["anon", "authenticated"]) {
      await db.exec(`set role ${role}`);
      await assert.rejects(page(), /permission denied/);
      await db.exec("reset role");
    }
    await db.exec("grant usage on schema storage to service_role; grant select on storage.objects to service_role; set role service_role");
    assert.equal((await page()).length, 100);
  } finally { await db.close(); }
});
