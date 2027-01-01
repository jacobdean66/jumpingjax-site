// The database store. It uses its own connection settings,
// DISPATCH_SUPABASE_URL and DISPATCH_SUPABASE_SERVICE_ROLE_KEY, and never
// falls back to the website's main database settings: the dispatch tables
// belong in a staging database, and this keeps a deployment from writing
// them anywhere it was not pointed at on purpose.
//
// Tables and the commit function: supabase/migrations/20270101230000_dispatch_api_staging.sql

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { IntegrationRequest } from "./adapters";
import type { CommitInput, CommitResult, DispatchStore, MediaRecord, StoredAnswer, StoredDay, StoredSession } from "./store";
import type { EmployeeRole, World } from "./types";

export class DispatchStoreNotConfiguredError extends Error {
  constructor() {
    super("Missing DISPATCH_SUPABASE_URL or DISPATCH_SUPABASE_SERVICE_ROLE_KEY");
    this.name = "DispatchStoreNotConfiguredError";
  }
}

export function createDispatchSupabaseClient(env: Record<string, string | undefined> = process.env): SupabaseClient {
  const url = env.DISPATCH_SUPABASE_URL?.trim();
  const key = env.DISPATCH_SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) throw new DispatchStoreNotConfiguredError();
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

const iso = (ms: number) => new Date(ms).toISOString();
function check(error: { message: string } | null) {
  if (error) throw new Error(`Dispatch store: ${error.message}`);
}

export class SupabaseDispatchStore implements DispatchStore {
  private client: SupabaseClient | null;
  constructor(client?: SupabaseClient) {
    this.client = client ?? null;
  }
  private get db(): SupabaseClient {
    this.client ??= createDispatchSupabaseClient();
    return this.client;
  }

  async loadDay(date: string): Promise<StoredDay | null> {
    const { data, error } = await this.db.from("dispatch_days").select("state, version").eq("business_date", date)
      .maybeSingle<{ state: World; version: number }>();
    check(error);
    return data ? { state: data.state, version: data.version } : null;
  }

  async createDay(date: string, state: World): Promise<void> {
    const { error } = await this.db.from("dispatch_days")
      .upsert({ business_date: date, state, version: 1 }, { onConflict: "business_date", ignoreDuplicates: true });
    check(error);
  }

  async findEvent(key: string): Promise<StoredAnswer | null> {
    const { data, error } = await this.db.from("dispatch_events").select("answer_status, answer").eq("idempotency_key", key)
      .maybeSingle<{ answer_status: number; answer: Record<string, unknown> }>();
    check(error);
    return data ? { status: data.answer_status, body: data.answer } : null;
  }

  async commitEvent(input: CommitInput): Promise<CommitResult> {
    const { data, error } = await this.db.rpc("dispatch_commit_event", {
      p_date: input.date,
      p_expected_version: input.expectedVersion,
      p_state: input.state,
      p_key: input.key,
      p_actor_id: input.actorId,
      p_event: input.event,
      p_answer_status: input.answer.status,
      p_answer: input.answer.body,
    });
    check(error);
    if (data === "ok" || data === "conflict" || data === "duplicate") return data;
    throw new Error("Dispatch store: unexpected commit answer");
  }

  async saveMedia(record: MediaRecord): Promise<void> {
    const { error } = await this.db.from("dispatch_media").upsert({
      id: record.id, content_type: record.contentType, byte_size: record.byteSize, sha256: record.sha256,
      uploaded_by: record.uploadedBy, business_date: record.date, updated_at: iso(record.at),
    }, { onConflict: "id" });
    check(error);
  }

  async createSession(input: Parameters<DispatchStore["createSession"]>[0]): Promise<void> {
    const { error } = await this.db.from("dispatch_sessions").insert({
      token_hash: input.tokenHash, employee_id: input.employeeId, role: input.role, device_id: input.deviceId,
      device_label: input.deviceLabel, created_at: iso(input.createdAt), expires_at: iso(input.expiresAt),
    });
    check(error);
  }

  async findSession(tokenHash: string): Promise<StoredSession | null> {
    const { data, error } = await this.db.from("dispatch_sessions").select("employee_id, role, expires_at, revoked_at").eq("token_hash", tokenHash)
      .maybeSingle<{ employee_id: string; role: EmployeeRole; expires_at: string; revoked_at: string | null }>();
    check(error);
    if (!data) return null;
    return {
      employeeId: data.employee_id, role: data.role, expiresAt: Date.parse(data.expires_at),
      revokedAt: data.revoked_at ? Date.parse(data.revoked_at) : null,
    };
  }

  async revokeSession(tokenHash: string, at: number): Promise<void> {
    const { error } = await this.db.from("dispatch_sessions").update({ revoked_at: iso(at) }).eq("token_hash", tokenHash).is("revoked_at", null);
    check(error);
  }

  async recordIntegrationRequest(request: IntegrationRequest): Promise<void> {
    const { error } = await this.db.from("dispatch_integration_requests").upsert({
      id: request.id, kind: request.kind, business_date: request.date, job_id: request.jobId, detail: request.detail,
      requested_at: iso(request.at), sent: false,
    }, { onConflict: "id", ignoreDuplicates: true });
    check(error);
  }
}
