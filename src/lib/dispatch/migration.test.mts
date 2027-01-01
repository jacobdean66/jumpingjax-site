import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { test } from "node:test";

// Runs the migration in a throwaway in-process database. Nothing here
// connects to a real database.
const sql = readFileSync(new URL("../../../supabase/migrations/20270101230000_dispatch_api_staging.sql", import.meta.url), "utf8");
const TABLES = ["dispatch_days", "dispatch_events", "dispatch_media", "dispatch_sessions", "dispatch_integration_requests"];

async function database() {
  const db = new PGlite();
  await db.exec("create role anon; create role authenticated; create role service_role;");
  await db.exec(sql);
  return db;
}

test("every dispatch table has row level security on, no policies and no public access", async () => {
  const db = await database();
  try {
    const tables = await db.query<{ relname: string; relrowsecurity: boolean }>(
      "select relname, relrowsecurity from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' order by relname");
    assert.deepEqual(tables.rows.map((row) => row.relname), [...TABLES].sort());
    assert.ok(tables.rows.every((row) => row.relrowsecurity));
    const policies = await db.query("select 1 from pg_policies where schemaname = 'public'");
    assert.equal(policies.rows.length, 0);
    for (const table of TABLES) {
      for (const role of ["anon", "authenticated"]) {
        for (const privilege of ["select", "insert", "update", "delete"]) {
          const check = await db.query<{ allowed: boolean }>("select has_table_privilege($1, $2, $3) as allowed", [role, `public.${table}`, privilege]);
          assert.equal(check.rows[0].allowed, false, `${role} ${privilege} ${table}`);
        }
      }
      const service = await db.query<{ allowed: boolean }>("select has_table_privilege('service_role', $1, 'select') as allowed", [`public.${table}`]);
      assert.equal(service.rows[0].allowed, true);
    }
    const signature = "public.dispatch_commit_event(date, integer, jsonb, text, text, jsonb, integer, jsonb)";
    for (const [role, allowed] of [["anon", false], ["authenticated", false], ["service_role", true]] as const) {
      const check = await db.query<{ allowed: boolean }>("select has_function_privilege($1, $2, 'execute') as allowed", [role, signature]);
      assert.equal(check.rows[0].allowed, allowed, role);
    }
    // Columns hold no contact or card details.
    const columns = await db.query<{ column_name: string }>("select column_name from information_schema.columns where table_schema = 'public'");
    assert.ok(columns.rows.every((row) => !/phone|email|card|password/.test(row.column_name)));
  } finally {
    await db.close();
  }
});

test("the commit function saves the day and the event together, or neither", async () => {
  const db = await database();
  try {
    const commit = async (version: number, key: string, title: string) => (await db.query<{ result: string }>(
      "select public.dispatch_commit_event('2027-01-15', $1, $2, $3, 'dispatch:dana', $4, 200, $5) as result",
      [version, JSON.stringify({ title }), key, JSON.stringify({ type: "dispatch.announce", at: 1 }), JSON.stringify({ ok: true, duplicate: false })],
    )).rows[0].result;
    const day = async () => (await db.query<{ version: number; state: { title: string } }>("select version, state from public.dispatch_days")).rows[0];

    assert.equal(await commit(1, "k0", "no day yet"), "conflict");
    await db.exec(`insert into public.dispatch_days(business_date, state) values ('2027-01-15', '{"title":"start"}')`);
    assert.equal(await commit(1, "k1", "first"), "ok");
    assert.deepEqual(await day(), { version: 2, state: { title: "first" } });
    // Worked out from an old version: refused, nothing saved.
    assert.equal(await commit(1, "k2", "stale"), "conflict");
    // A key seen before: nothing changes, even with the right version.
    assert.equal(await commit(2, "k1", "again"), "duplicate");
    assert.deepEqual(await day(), { version: 2, state: { title: "first" } });
    assert.equal(await commit(2, "k2", "second"), "ok");
    assert.deepEqual(await day(), { version: 3, state: { title: "second" } });
    const events = await db.query<{ idempotency_key: string; event_type: string; answer_status: number }>(
      "select idempotency_key, event_type, answer_status from public.dispatch_events order by idempotency_key");
    assert.deepEqual(events.rows, [
      { idempotency_key: "k1", event_type: "dispatch.announce", answer_status: 200 },
      { idempotency_key: "k2", event_type: "dispatch.announce", answer_status: 200 },
    ]);
  } finally {
    await db.close();
  }
});

test("a request can never be recorded as sent, and sessions must expire", async () => {
  const db = await database();
  try {
    await db.exec("insert into public.dispatch_integration_requests(id, kind, business_date, job_id, requested_at) values ('r1', 'communication', '2027-01-15', 'j1', now())");
    await assert.rejects(() => db.exec("update public.dispatch_integration_requests set sent = true"));
    await assert.rejects(() => db.exec("insert into public.dispatch_integration_requests(id, kind, business_date, job_id, requested_at, sent) values ('r2', 'paymentLink', '2027-01-15', 'j1', now(), true)"));
    await assert.rejects(() => db.exec("insert into public.dispatch_sessions(token_hash, employee_id, role) values ('h', 'driver:alex', 'driver')"));
    await assert.rejects(() => db.exec("insert into public.dispatch_sessions(token_hash, employee_id, role, expires_at) values ('h', 'driver:alex', 'driver', now() - interval '1 hour')"));
    await assert.rejects(() => db.exec("insert into public.dispatch_sessions(token_hash, employee_id, role, expires_at) values ('h', 'driver:alex', 'admin', now() + interval '1 hour')"));
    await db.exec("insert into public.dispatch_sessions(token_hash, employee_id, role, expires_at) values ('h', 'driver:alex', 'driver', now() + interval '12 hours')");
  } finally {
    await db.close();
  }
});
