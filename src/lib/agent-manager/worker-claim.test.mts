import assert from "node:assert/strict";
import { test } from "node:test";
import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";

// The production route and Supabase client run against a transport stub.
// No real credential, database, scheduler, or provider is involved.
async function exercise(claims: unknown[], authorized = true) {
  const prior = globalThis.fetch;
  const previous = { ...process.env };
  const secret = randomUUID();
  process.env.CRON_SECRET = secret;
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://worker-fixture.invalid";
  process.env.SUPABASE_SERVICE_ROLE_KEY = randomUUID();
  const writes: string[] = [];
  let claimsMade = 0;
  let invalidFinish = false;
  globalThis.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    assert.equal(url.origin, "https://worker-fixture.invalid");
    const path = url.pathname.replace("/rest/v1/", "");
    if (path === "rpc/recover_expired_agent_jobs" || path === "rpc/reconcile_agent_network_tasks") {
      return Response.json(null);
    }
    if (path === "rpc/claim_agent_job") {
      const row = claims[claimsMade++];
      if (row === undefined) return Response.json({ message: "fixture error" }, { status: 500 });
      return Response.json(row);
    }
    writes.push(path);
    if (path === "agent_jobs") {
      const id = url.searchParams.get("id");
      invalidFinish = id === "eq.null";
      if (invalidFinish) return Response.json({ message: "invalid UUID" }, { status: 400 });
      assert.equal(init?.method, "PATCH");
      assert.equal(id, "eq." + (claims[0] as {id: string}).id);
      assert.match(url.searchParams.get("claimed_by") ?? "", /^eq\.cron:/);
      return Response.json(claims[0]);
    }
    assert.ok(path === "agents" || path === "agent_events");
    return new Response(null, {status: 204});
  };
  try {
    const { GET } = await import("../../app/api/cron/agent-worker/route");
    const req = new Request("https://worker-fixture.invalid/api/cron/agent-worker", {
      headers: authorized ? { authorization: "Bearer " + secret } : {},
    });
    const res = await GET(req as NextRequest);
    return { status: res.status, body: await res.json(), claimsMade, writes, invalidFinish };
  } finally {
    globalThis.fetch = prior;
    for (const k of ["CRON_SECRET", "NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"]) {
      if (previous[k] === undefined) delete process.env[k];
      else process.env[k] = previous[k];
    }
  }
}

// Exact null composite shape returned by SELECT * FROM claim_agent_job(...).
const empty = {
  "id": null,
  "agent_id": null,
  "job_type": null,
  "source": null,
  "priority": null,
  "status": null,
  "payload": null,
  "idempotency_key": null,
  "attempt_count": null,
  "max_attempts": null,
  "worker_invocation_count": null,
  "max_worker_invocations": null,
  "timeout_seconds": null,
  "approval_required": null,
  "approval_status": null,
  "claimed_by": null,
  "claimed_at": null,
  "lease_expires_at": null,
  "started_at": null,
  "completed_at": null,
  "next_retry_at": null,
  "result_summary": null,
  "error_summary": null,
  "created_at": null,
  "updated_at": null
};

test("empty composite and scalar null both stop before any writes", async () => {
  for (const row of [empty, null]) {
    const result = await exercise([row]);
    assert.deepEqual(result, { status:200, body:{ok:true,processedCount:0,processed:[]},
      claimsMade:1, writes:[], invalidFinish:false });
  }
});

test("finish a real claim once and stop at the empty row", async () => {
  const job = {id:randomUUID(), agent_id:randomUUID(), job_type:"system.health_check",
    status:"claimed", timeout_seconds:10, payload:{}};
  const result = await exercise([job,empty]);
  assert.equal(result.status,200);
  assert.deepEqual(result.body,{ok:true,processedCount:1,processed:[job.id]});
  assert.equal(result.claimsMade,2);
  assert.deepEqual(result.writes,["agent_jobs","agents","agent_events"]);
});

test("incomplete claims and actual RPC failures remain errors without writes", async () => {
  for (const row of [{...empty,job_type:"system.health_check"}, {}, {id:"null"}, undefined]) {
    const result = await exercise([row]);
    assert.equal(result.status,503);
    assert.deepEqual(result.writes,[]);
  }
});

test("missing authorization never reaches the claim RPC", async () => {
  const result = await exercise([empty],false);
  assert.equal(result.status,401);
  assert.equal(result.claimsMade,0);
  assert.deepEqual(result.writes,[]);
});
