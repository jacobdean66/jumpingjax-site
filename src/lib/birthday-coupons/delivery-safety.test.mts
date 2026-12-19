import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import type { SupabaseClient } from "@supabase/supabase-js";
import { sendClaimedBirthdayCoupon, type BirthdayCouponOutreachRow } from "./service";

const migration = new URL("../../../supabase/migrations/20261211041000_birthday_coupon_transport_fence.sql", import.meta.url);
const id = "11111111-1111-4111-8111-111111111111";
const asOf = "2026-12-11";
async function fixture(legacy = false) {
  const db = new PGlite();
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
    CREATE TABLE public.waiver_submissions(id uuid PRIMARY KEY);
    CREATE TABLE public.waiver_participants(id uuid PRIMARY KEY);
    INSERT INTO public.waiver_submissions VALUES ('${id}');
    INSERT INTO public.waiver_participants VALUES ('${id}');`);
  await db.exec(await readFile(new URL("../../../supabase/migrations/20260820090000_create_birthday_coupon_outreach.sql", import.meta.url), "utf8"));
  await db.exec(`INSERT INTO public.birthday_coupon_outreach
    (id,waiver_submission_id,waiver_participant_id,child_identity_key,signer_email,child_first_name,child_last_name,child_dob,birthday_year,birthday_date,send_on)
    VALUES ('${id}','${id}','${id}',repeat('a',64),'guardian@example.invalid','Child','Example','2018-01-11',2027,'2027-01-11','2026-12-11');`);
  if (legacy) await db.exec("UPDATE public.birthday_coupon_outreach SET attempt_count=1,status='failed',last_error='email_delivery_failed'");
  await db.exec(await readFile(migration, "utf8"));
  return db;
}
async function claim(db: PGlite) {
  return (await db.query<BirthdayCouponOutreachRow>("SELECT * FROM public.claim_due_birthday_coupon_outreach($1::date,25,30)", [asOf])).rows;
}
async function row(db: PGlite) {
  return (await db.query<BirthdayCouponOutreachRow>("SELECT * FROM public.birthday_coupon_outreach WHERE id=$1::uuid", [id])).rows[0];
}
async function expire(db: PGlite) {
  await db.exec("UPDATE public.birthday_coupon_outreach SET claim_expires_at=now()-interval '1 minute',updated_at=now()-interval '10 minutes'");
}
type Fault = { rpc: string; mode: "lost" | "false" | "error" | "throw" };
function client(db: PGlite, fault?: Fault): SupabaseClient {
  return { rpc: async (name: string, args: Record<string, unknown>) => {
    if (fault?.rpc === name && fault.mode === "false") return { data: false, error: null };
    if (fault?.rpc === name && fault.mode === "error") return { data: null, error: { message: "fixture database unavailable" } };
    if (fault?.rpc === name && fault.mode === "throw") throw new Error("fixture connection lost");
    const entries = Object.entries(args);
    const sql = `SELECT public.${name}(${entries.map(([key], i) => `${key} => $${i+1}`).join(",")}) AS ack`;
    const data = (await db.query<{ack: boolean}>(sql, entries.map(([,value]) => value))).rows[0].ack;
    if (fault?.rpc === name && fault.mode === "lost") return { data: null, error: { message: "fixture ACK lost after commit" } };
    return { data, error: null };
  }} as unknown as SupabaseClient;
}
async function send(db: PGlite, claimed: BirthdayCouponOutreachRow, fault?: Fault) {
  return sendClaimedBirthdayCoupon({ supabase: client(db, fault), row: claimed, resendApiKey: "fixture-not-a-real-api-key" });
}

test("pretransport lease recovery is bounded rather than claiming forever", async () => {
  const db = await fixture();
  try {
    for (let i=0;i<3;i++) { assert.equal((await claim(db)).length,1); await expire(db); }
    assert.equal((await claim(db)).length,0);
  } finally { await db.close(); }
});

test("legacy attempted unsent rows are held because prior transport cannot be disproved", async () => {
  const db = await fixture(true);
  try { assert.equal((await claim(db)).length,0); assert.equal((await row(db)).status,"uncertain"); }
  finally { await db.close(); }
});

test("timeout after provider transport never becomes a retryable failure", async t => {
  const db = await fixture();
  let calls=0;
  t.mock.method(globalThis,"fetch",async () => { calls++; throw new Error("fixture timeout after acceptance"); });
  try {
    const [claimed] = await claim(db);
    assert.equal(await send(db,claimed),"uncertain");
    await expire(db);
    assert.equal((await claim(db)).length,0);
    assert.equal(await send(db,claimed),"uncertain");
    assert.equal(calls,1);
  } finally { await db.close(); }
});

test("two callers sharing a claim send once and retain the same Resend idempotency key", async t => {
  const db = await fixture();
  const keys: (string | null)[] = [];
  t.mock.method(globalThis, "fetch", async (_url: unknown, init: RequestInit) => {
    keys.push(new Headers(init.headers).get("idempotency-key"));
    return Response.json({ id: "fixture-accepted" });
  });
  try {
    await db.exec("SET ROLE service_role");
    const claims = (await Promise.all([claim(db), claim(db)])).flat();
    assert.equal(claims.length, 1);
    const [lease] = claims;
    await expire(db);
    const [current] = await claim(db);
    assert.notEqual(current.claim_token, lease.claim_token);
    assert.equal(await send(db, lease), "uncertain");
    assert.deepEqual(keys, []);
    const outcomes = await Promise.all([send(db, current), send(db, current)]);
    assert.deepEqual(outcomes.sort(), ["sent", "uncertain"]);
    assert.deepEqual(keys, ["birthday-coupon:" + id + ":2027"]);
    assert.equal((await row(db)).status, "sent");
    assert.deepEqual(await claim(db), []);
  } finally { await db.close(); }
});

for (const stage of ["begin_birthday_coupon_outreach_send", "mark_birthday_coupon_outreach_sent"]) {
  test("lost committed acknowledgement holds delivery at " + stage, async t => {
    const db = await fixture();
    let calls = 0;
    t.mock.method(globalThis, "fetch", async () => {
      calls++;
      return Response.json({ id: "fixture-accepted" });
    });
    try {
      const [lease] = await claim(db);
      assert.equal(await send(db, lease, { rpc: stage, mode: "lost" }), "uncertain");
      const startedOnly = stage.startsWith("begin");
      assert.equal((await row(db)).status, startedOnly ? "uncertain" : "sent");
      await expire(db);
      assert.deepEqual(await claim(db), []);
      await send(db, lease);
      assert.equal(calls, startedOnly ? 0 : 1);
    } finally { await db.close(); }
  });
}

test("unconfirmed starts cannot send and a rejected completion cannot claim success", async t => {
  const db = await fixture();
  let calls = 0;
  t.mock.method(globalThis, "fetch", async () => {
    calls++;
    return Response.json({ id: "fixture-accepted" });
  });
  try {
    const [lease] = await claim(db);
    for (const mode of ["false", "throw", "error"] as const) {
      assert.equal(await send(db, lease, {rpc: "begin_birthday_coupon_outreach_send", mode}), "uncertain");
    }
    assert.equal(calls, 0);
    assert.equal(await send(db, lease, {rpc: "mark_birthday_coupon_outreach_sent", mode: "false"}), "uncertain");
    await expire(db);
    assert.deepEqual(await claim(db), []);
    assert.equal(calls, 1);
  } finally { await db.close(); }
});

test("only service role can access the coupon queue and delivery functions", async () => {
  const db = await fixture();
  try {
    for (const role of ["anon", "authenticated"]) {
      await db.exec("SET ROLE " + role);
      await assert.rejects(claim(db), { code: "42501" });
      await assert.rejects(row(db), { code: "42501" });
      for (const rpc of ["begin_birthday_coupon_outreach_send(null,null)",
        "mark_birthday_coupon_outreach_sent(null,null)", "mark_birthday_coupon_outreach_failed(null,null,null)"]) {
        await assert.rejects(db.query("select public." + rpc), { code: "42501" });
      }
      await db.exec("RESET ROLE");
    }
  } finally { await db.close(); }
});

test("failed local preparation can recover after cooldown without starting delivery", async t => {
  const db = await fixture();
  let calls = 0;
  t.mock.method(globalThis, "fetch", async () => {
    calls++;
    return Response.json({ id: "fixture-accepted" });
  });
  try {
    await db.exec("SET ROLE service_role");
    const [lease] = await claim(db);
    const outcome = await sendClaimedBirthdayCoupon({ row: lease, supabase: client(db), resendApiKey: " " });
    assert.equal(outcome, "failed");
    assert.equal((await row(db)).transport_started_at, null);
    assert.deepEqual(await claim(db), []);
    assert.equal(calls, 0);
    await expire(db);
    const [retry] = await claim(db);
    assert.equal(await send(db, retry), "sent");
    assert.equal(calls, 1);
  } finally { await db.close(); }
});
