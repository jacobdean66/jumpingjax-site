import "server-only";
import { createServiceRoleClient } from "@/lib/supabase/admin";
import { configuredDeterministicWorkers, selectWorker } from "./worker";
import { INVITATION_SUPERVISION_JOB_TYPE } from "./invitation-supervisor";
import type { AgentDashboard, AgentJob } from "./types";

const SAFE_JOB_TYPES = new Set(["system.health_check"]);
const APPROVAL_ACTIONS = new Set(["production.deploy", "database.destructive", "schema.production", "credentials.change", "provider.paid_enable", "billing.change", "message.bulk", "git.destructive", "git.merge_protected"]);
const PAUSEABLE_AGENT_KEYS = new Set(["booking", "waiver", "social", "nomination", "coding", "availability", "answering-machine", "receptionist", "campaign-strategist", "creative-director", "independent-reviewer", "social-strategy-copy", "image-director", "video-director"]);

export function requiresApproval(jobType: string) { return APPROVAL_ACTIONS.has(jobType); }
export function isSafeManualJob(jobType: string) { return SAFE_JOB_TYPES.has(jobType); }

export async function enqueueJob(input: { agentKey: string; jobType: string; source: string; payload?: Record<string, unknown>; idempotencyKey: string; actorId: string }) {
  const db = createServiceRoleClient();
  const approvalRequired = requiresApproval(input.jobType);
  const { data, error } = await db.rpc("enqueue_agent_job", { p_agent_key: input.agentKey, p_job_type: input.jobType, p_source: input.source, p_payload: input.payload ?? {}, p_idempotency_key: input.idempotencyKey, p_priority: 100, p_approval_required: approvalRequired });
  if (error) throw new Error(`Unable to enqueue agent job: ${error.message}`);
  const job = data as AgentJob;
  if (approvalRequired) {
    await db.from("agent_approvals").upsert({ job_id: job.id, action_type: input.jobType, requested_by: input.actorId }, { onConflict: "job_id", ignoreDuplicates: true });
  }
  return job;
}

export async function runOne(workerId: string): Promise<AgentJob | null> {
  const db = createServiceRoleClient();
  await db.rpc("recover_expired_agent_jobs");
  // The additive network migration may not yet be active during staged rollout.
  const reconciliation = await db.rpc("reconcile_agent_network_tasks");
  if (reconciliation.error && !["42883", "PGRST202"].includes(reconciliation.error.code)) throw new Error("Agent conversation recovery unavailable.");
  const { data, error } = await db.rpc("claim_agent_job", { p_worker_id: workerId, p_lease_seconds: 90 });
  if (error) throw new Error(`Unable to claim job: ${error.message}`);
  // A null composite from SELECT * FROM claim_agent_job(...) can arrive as
  // a row of nulls. Stop before dispatch or an update filtered by id=eq.null.
  if (data === null) return null;
  if (typeof data !== "object" || Array.isArray(data)) throw new Error("Invalid agent job claim");
  if (data.id === null && data.agent_id === null && data.job_type === null &&
      Object.values(data).every(value => value === null)) return null;
  const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
  if (typeof data.id !== "string" || !uuid.test(data.id) ||
      typeof data.agent_id !== "string" || !uuid.test(data.agent_id) ||
      typeof data.job_type !== "string" || !data.job_type.trim() || data.status !== "claimed") {
    throw new Error("Invalid agent job claim");
  }
  const job = data as AgentJob;
  if (job.job_type === "agent.network.dispatch") {
    const { runNetworkJob } = await import("./network/service");
    return runNetworkJob(job, workerId);
  }
  const worker = selectWorker(job, configuredDeterministicWorkers());
  const result = worker ? await worker.execute(job, AbortSignal.timeout(job.timeout_seconds * 1000)) : { ok: false as const, summary: "No configured worker supports this job type", transient: false };
  const finished = new Date().toISOString();
  const retry = !result.ok && result.transient && job.attempt_count < job.max_attempts;
  const status = result.ok ? "succeeded" : retry ? "queued" : "failed";
  const nextRetry = retry ? new Date(Date.now() + Math.min(300_000, 5_000 * 2 ** job.attempt_count)).toISOString() : null;
  const { data: updated, error: updateError } = await db.from("agent_jobs").update({ status, result_summary: result.ok ? result.summary : null, error_summary: result.ok ? null : result.summary, completed_at: retry ? null : finished, next_retry_at: nextRetry, claimed_by: null, lease_expires_at: null, updated_at: finished }).eq("id", job.id).eq("claimed_by", workerId).select("*").single();
  if (updateError) throw new Error(`Unable to finish job: ${updateError.message}`);
  const invitationReview = job.job_type === INVITATION_SUPERVISION_JOB_TYPE;
  let pendingInvitation: { id: string } | null = null;
  if (invitationReview && result.ok) {
    const pending = await db.from("agent_jobs").select("id").eq("agent_id", job.agent_id)
      .eq("job_type", INVITATION_SUPERVISION_JOB_TYPE).neq("id", job.id)
      .in("status", ["queued", "claimed", "running"]).order("created_at", { ascending: true }).limit(1).maybeSingle();
    if (pending.error) throw new Error("Invitation supervision activity unavailable.");
    pendingInvitation = pending.data;
  }
  await db.from("agents").update({ status: result.ok ? pendingInvitation ? "working" : "idle" : retry ? invitationReview ? "working" : "idle" : "error", current_job_id: pendingInvitation?.id ?? null, last_activity_at: finished, ...(result.ok && (!invitationReview || job.payload.stage === "booking") ? { last_success_at: finished } : {}), updated_at: finished }).eq("id", job.agent_id);
  await db.from("agent_events").insert({ agent_id: job.agent_id, job_id: job.id, event_type: result.ok ? "job.succeeded" : retry ? "job.retry_scheduled" : "job.failed", summary: result.summary });
  return updated as AgentJob;
}

export async function loadDashboard(): Promise<AgentDashboard> {
  const db = createServiceRoleClient();
  const staleBefore = new Date(Date.now() - 15 * 60_000).toISOString();
  const [agents, jobs, events, approvals, settings, queued, claimed, running, stale, oldestActive] = await Promise.all([
    db.from("agents").select("*").order("display_name"),
    db.from("agent_jobs").select("*").order("created_at", { ascending: false }).limit(40),
    db.from("agent_events").select("id,event_type,summary,created_at,job_id").order("created_at", { ascending: false }).limit(50),
    db.from("agent_approvals").select("id,job_id,action_type,status,created_at").eq("status", "pending").order("created_at"),
    db.from("agent_manager_settings").select("*").eq("singleton", true).single(),
    db.from("agent_jobs").select("id", { count: "exact", head: true }).eq("status", "queued"),
    db.from("agent_jobs").select("id", { count: "exact", head: true }).eq("status", "claimed"),
    db.from("agent_jobs").select("id", { count: "exact", head: true }).eq("status", "running"),
    db.from("agent_jobs").select("id", { count: "exact", head: true }).in("status", ["queued", "claimed", "running"]).lt("updated_at", staleBefore),
    db.from("agent_jobs").select("created_at").in("status", ["queued", "claimed", "running"]).order("created_at", { ascending: true }).limit(1).maybeSingle(),
  ]);
  const error = [agents.error,jobs.error,events.error,approvals.error,settings.error,queued.error,claimed.error,running.error,stale.error,oldestActive.error].find(Boolean);
  if (error) throw new Error(`Agent dashboard unavailable: ${error.message}`);
  const agentRows = agents.data as AgentDashboard["agents"];
  const supervisor = agentRows.find((agent) => agent.key === "supervisor");
  return {
    generatedAt: new Date().toISOString(),
    emergencyStop: Boolean(settings.data.emergency_stop),
    maxConcurrency: settings.data.max_concurrency,
    agents: agentRows,
    jobs: jobs.data as AgentDashboard["jobs"],
    events: events.data as AgentDashboard["events"],
    approvals: approvals.data as AgentDashboard["approvals"],
    queue: {
      queued: queued.count ?? 0,
      claimed: claimed.count ?? 0,
      running: running.count ?? 0,
      stale: stale.count ?? 0,
      oldestActiveAt: oldestActive.data?.created_at ?? null,
      watcherLastSeenAt: supervisor?.last_activity_at ?? null,
    },
  };
}

export async function assertAgentDispatchAllowed(agentKey: string) {
  const db = createServiceRoleClient();
  const [agent, settings] = await Promise.all([
    db.from("agents").select("id,enabled,paused").eq("key", agentKey).single(),
    db.from("agent_manager_settings").select("emergency_stop").eq("singleton", true).single(),
  ]);
  if (agent.error || settings.error) throw new Error("Agent dispatch state is unavailable");
  if (settings.data.emergency_stop) throw new Error("Agent Manager emergency stop is active");
  if (!agent.data.enabled || agent.data.paused) throw new Error("Agent is paused or disabled");
}

export async function attachTriggerRun(job: AgentJob, runId: string) {
  const db = createServiceRoleClient();
  const now = new Date().toISOString();
  const { data: updated, error } = await db.from("agent_jobs").update({
    status: "running",
    payload: { ...job.payload, triggerRunId: runId },
    started_at: now,
    updated_at: now,
  }).eq("id", job.id)
    .eq("job_type", "nomination.email.ingest")
    .in("status", ["queued", "claimed", "running"])
    .select("id")
    .maybeSingle();
  if (error) throw new Error("Unable to attach Trigger.dev run");
  if (!updated) return;
  await db.from("agents").update({
    status: "working",
    current_job_id: job.id,
    last_activity_at: now,
    updated_at: now,
  }).eq("id", job.agent_id);
}

export async function recordNominationJobResult(input: {
  jobId: string;
  sourceEventId: string;
  attempt: number;
  ok: boolean;
  created?: boolean;
}) {
  const db = createServiceRoleClient();
  const { data: job, error: loadError } = await db.from("agent_jobs")
    .select("id,agent_id,job_type,payload,status")
    .eq("id", input.jobId)
    .single();
  if (loadError || job?.job_type !== "nomination.email.ingest" || job.payload?.sourceEventId !== input.sourceEventId) {
    throw new Error("Nomination Agent job correlation failed");
  }

  const now = new Date().toISOString();
  const finalFailure = !input.ok && input.attempt >= 3;
  const status = input.ok ? "succeeded" : finalFailure ? "failed" : "running";
  const summary = input.ok
    ? input.created === false
      ? "Source event was already stored; no duplicate nomination was created."
      : "Nomination stored through the existing giveaway path; AI calls 0."
    : finalFailure
      ? "Nomination processing failed after bounded retries."
      : "Nomination processing failed; Trigger.dev retry remains bounded.";

  const { error: updateError } = await db.from("agent_jobs").update({
    status,
    attempt_count: input.attempt,
    result_summary: input.ok ? summary : null,
    error_summary: input.ok ? null : summary,
    completed_at: input.ok || finalFailure ? now : null,
    updated_at: now,
  }).eq("id", input.jobId);
  if (updateError) throw new Error("Unable to record Nomination Agent result");

  await Promise.all([
    db.from("agents").update({
      status: input.ok ? "idle" : finalFailure ? "error" : "working",
      current_job_id: input.ok || finalFailure ? null : input.jobId,
      last_activity_at: now,
      ...(input.ok ? { last_success_at: now } : {}),
      updated_at: now,
    }).eq("id", job.agent_id),
    db.from("agent_events").insert({
      agent_id: job.agent_id,
      job_id: input.jobId,
      event_type: input.ok ? "job.succeeded" : finalFailure ? "job.failed" : "job.retrying",
      summary,
      metadata: { attempt: input.attempt, aiInvocations: 0 },
    }),
  ]);
}

export async function setAgentPaused(agentId: string, paused: boolean, actorId: string) {
  const db=createServiceRoleClient(); const now=new Date().toISOString();
  const { data: target, error: targetError } = await db.from("agents").select("key").eq("id", agentId).single();
  if (targetError || !target || !PAUSEABLE_AGENT_KEYS.has(String(target.key))) throw new Error("Agent has no pauseable worker");
  const { data,error }=await db.from("agents").update({ paused,status:paused?"paused":"idle",updated_at:now }).eq("id",agentId).select("*").single();
  if(error) throw new Error(error.message); await db.from("agent_events").insert({agent_id:agentId,event_type:paused?"agent.paused":"agent.resumed",actor_id:actorId,summary:paused?"Agent paused by owner":"Agent resumed by owner"}); return data;
}

export async function setEmergencyStop(stopped:boolean,actorId:string){const db=createServiceRoleClient();const {error}=await db.from("agent_manager_settings").update({emergency_stop:stopped,updated_by:actorId,updated_at:new Date().toISOString()}).eq("singleton",true);if(error)throw new Error(error.message);await db.from("agent_events").insert({event_type:stopped?"manager.stopped":"manager.resumed",actor_id:actorId,summary:stopped?"Emergency stop enabled":"Emergency stop released"});}

export async function decideApproval(
  approvalId: string,
  decision: "approved" | "rejected",
  actorId: string,
) {
  const db = createServiceRoleClient();
  const { data: current, error: currentError } = await db
    .from("agent_approvals")
    .select("id,action_type")
    .eq("id", approvalId)
    .single();
  if (currentError) throw new Error(currentError.message);
  if (current.action_type === "booking.composite.intent.stage") {
    const { data, error } = await db.rpc("decide_composite_booking_intent", {
      p_approval_id: approvalId,
      p_decision: decision,
      p_actor_id: actorId,
    });
    if (error) throw new Error(error.message);
    return data;
  }

  const now = new Date().toISOString();
  const { data, error } = await db
    .from("agent_approvals")
    .update({ status: decision, decided_by: actorId, decided_at: now })
    .eq("id", approvalId)
    .eq("status", "pending")
    .select("*")
    .single();
  if (error) throw new Error(error.message);
  await db
    .from("agent_jobs")
    .update({
      approval_status: decision,
      status: decision === "approved" ? "queued" : "cancelled",
      completed_at: decision === "rejected" ? now : null,
      updated_at: now,
    })
    .eq("id", data.job_id)
    .eq("status", "approval_required");
  await db.from("agent_events").insert({
    job_id: data.job_id,
    event_type: `approval.${decision}`,
    actor_id: actorId,
    summary: `Owner ${decision} requested action`,
  });
  return data;
}
