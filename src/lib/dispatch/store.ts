// Where the dispatch API keeps its state. Route handlers only ever talk to
// this interface; tests use the in-memory store and a deployment uses the
// database store in supabase-store.ts.

import type { IntegrationRequest } from "./adapters";
import type { DispatchEvent, EmployeeRole, World } from "./types";

export type StoredDay = { state: World; version: number };
export type StoredAnswer = { status: number; body: Record<string, unknown> };
export type StoredSession = { employeeId: string; role: EmployeeRole; expiresAt: number; revokedAt: number | null };
export type MediaRecord = { id: string; contentType: string; byteSize: number; sha256: string; uploadedBy: string; date: string; at: number };
export type CommitInput = {
  date: string;
  /** The version the new state was worked out from. */
  expectedVersion: number;
  state: World;
  key: string;
  actorId: string;
  event: DispatchEvent;
  answer: StoredAnswer;
};
/** "conflict": someone saved first, load again and retry. "duplicate": this key was already saved. */
export type CommitResult = "ok" | "conflict" | "duplicate";

export interface DispatchStore {
  loadDay(date: string): Promise<StoredDay | null>;
  /** Saves the day's starting state. Does nothing when the day already exists. */
  createDay(date: string, state: World): Promise<void>;
  /** The answer first given for an Idempotency-Key, if any. */
  findEvent(key: string): Promise<StoredAnswer | null>;
  /** Saves the new state and the event together, or neither. */
  commitEvent(input: CommitInput): Promise<CommitResult>;
  saveMedia(record: MediaRecord): Promise<void>;
  createSession(input: { tokenHash: string; employeeId: string; role: EmployeeRole; deviceId: string | null; deviceLabel: string | null; createdAt: number; expiresAt: number }): Promise<void>;
  findSession(tokenHash: string): Promise<StoredSession | null>;
  revokeSession(tokenHash: string, at: number): Promise<void>;
  /** Writes down a message or payment-link request that was not sent. Once per id. */
  recordIntegrationRequest(request: IntegrationRequest): Promise<void>;
}

/** Keeps everything in this process. For tests and local development only. */
export class MemoryDispatchStore implements DispatchStore {
  readonly days = new Map<string, StoredDay>();
  readonly events = new Map<string, CommitInput>();
  readonly media = new Map<string, MediaRecord>();
  readonly sessions = new Map<string, StoredSession>();
  readonly integrationRequests = new Map<string, IntegrationRequest>();

  async loadDay(date: string) {
    const day = this.days.get(date);
    return day ? { state: structuredClone(day.state), version: day.version } : null;
  }
  async createDay(date: string, state: World) {
    if (!this.days.has(date)) this.days.set(date, { state: structuredClone(state), version: 1 });
  }
  async findEvent(key: string) {
    const saved = this.events.get(key);
    return saved ? structuredClone(saved.answer) : null;
  }
  async commitEvent(input: CommitInput): Promise<CommitResult> {
    if (this.events.has(input.key)) return "duplicate";
    const day = this.days.get(input.date);
    if (!day || day.version !== input.expectedVersion) return "conflict";
    this.days.set(input.date, { state: structuredClone(input.state), version: day.version + 1 });
    this.events.set(input.key, structuredClone(input));
    return "ok";
  }
  async saveMedia(record: MediaRecord) {
    this.media.set(record.id, { ...record });
  }
  async createSession(input: Parameters<DispatchStore["createSession"]>[0]) {
    this.sessions.set(input.tokenHash, { employeeId: input.employeeId, role: input.role, expiresAt: input.expiresAt, revokedAt: null });
  }
  async findSession(tokenHash: string) {
    const session = this.sessions.get(tokenHash);
    return session ? { ...session } : null;
  }
  async revokeSession(tokenHash: string, at: number) {
    const session = this.sessions.get(tokenHash);
    if (session && session.revokedAt === null) session.revokedAt = at;
  }
  async recordIntegrationRequest(request: IntegrationRequest) {
    if (!this.integrationRequests.has(request.id)) this.integrationRequests.set(request.id, structuredClone(request));
  }
}
