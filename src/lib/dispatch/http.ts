// The dispatch API's request handling, written against the DispatchStore and
// adapter interfaces so tests can run it with everything in memory. The
// files under src/app/api/dispatch/v1 only pass requests in here.
//
// Contract (same as the phone app's built-in reference server):
//   POST   /api/dispatch/v1/session            sign in  -> { ok, sessionToken, driver: { id, name }, role, expiresAt }
//   DELETE /api/dispatch/v1/session            sign out -> { ok }
//   GET    /api/dispatch/v1/snapshot           the day, limited to the caller
//   POST   /api/dispatch/v1/events             one change, with an Idempotency-Key header -> { ok, duplicate }
//   PUT    /api/dispatch/v1/media/{id}         { contentType, data } -> { ok }   (POST is accepted too)
//   GET    /api/dispatch/v1/agreements/{order} -> { contentType, data }
// Refusals answer { error } with 400, 401, 403, 404, 409 or 422.

import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { rateLimit } from "@/lib/rate-limit";
import {
  NotEnabledError, requestsFrom,
  type CustomerCommunicationsAdapter, type DayDataSource, type DispatchAccounts, type DocumentsAdapter, type PaymentLinkAdapter,
} from "./adapters";
import { effectiveSettings, type DispatchConfig } from "./config";
import { applyEvent, employeeById, parseEvent, RuleError, scopeFor } from "./rules";
import type { DispatchStore, StoredDay } from "./store";
import { SYNTHETIC_ACCOUNTS } from "./synthetic";
import type { Employee } from "./types";

export type DispatchRuntime = {
  config: () => DispatchConfig;
  store: DispatchStore;
  now: () => number;
  dayData: DayDataSource;
  accounts: DispatchAccounts;
  communications: CustomerCommunicationsAdapter;
  paymentLinks: PaymentLinkAdapter;
  documents: DocumentsAdapter;
};

/** The business runs on Eastern time; a working day is a calendar day there. */
const BUSINESS_TIME_ZONE = "America/New_York";
const MAX_EVENT_BYTES = 256 * 1024;
const MAX_MEDIA_BYTES = 8 * 1024 * 1024;
const MEDIA_TYPES = ["image/jpeg", "image/png", "image/heic", "image/webp"];
const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const COMMIT_ATTEMPTS = 8;

export function businessDate(now: number): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: BUSINESS_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(now));
}

function json(status: number, body: Record<string, unknown>, headers: Record<string, string> = {}): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });
}
const signInAgain = () => json(401, { error: "Sign in again." });

export const hashDispatchToken = (token: string) => createHash("sha256").update(`dispatch-v1:${token}`).digest("hex");

/** The token must arrive in the Authorization header. One in the address is never read. */
function bearerToken(req: Request): string {
  const header = req.headers.get("authorization") ?? "";
  return header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "";
}

function samePassword(given: string, expected: string): boolean {
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

/** Sign-in for the invented staff: a fixed list of names and one password from the environment. */
export function syntheticAccounts(config: () => DispatchConfig): DispatchAccounts {
  return {
    async verify(username, password) {
      const expected = config().demoPassword;
      const account = SYNTHETIC_ACCOUNTS.find((candidate) => candidate.username === username.trim().toLowerCase());
      // Compare even when there is nothing to match, so timing tells nothing.
      const matches = samePassword(password, expected ?? randomBytes(16).toString("hex"));
      return expected && account && matches ? { employeeId: account.employeeId } : null;
    },
  };
}

export function createDispatchHandlers(runtime: DispatchRuntime) {
  const { store } = runtime;

  async function loadToday(): Promise<StoredDay & { date: string }> {
    const config = runtime.config();
    const now = runtime.now();
    const date = businessDate(now);
    const settings = effectiveSettings(config, {
      communicationsCanSend: runtime.communications.canSend,
      paymentLinksCanSend: runtime.paymentLinks.canSend,
    });
    let day = await store.loadDay(date);
    if (!day) {
      await store.createDay(date, await runtime.dayData.seed({ date, now, settings }));
      day = await store.loadDay(date);
      if (!day) throw new Error("The day could not be created.");
    }
    // The switches decide, not whatever was true when the day was first saved.
    day.state.settings = settings;
    return { ...day, date };
  }

  async function signedIn(req: Request, day: StoredDay): Promise<{ actor: Employee; tokenHash: string } | null> {
    const token = bearerToken(req);
    if (!token) return null;
    const tokenHash = hashDispatchToken(token);
    const session = await store.findSession(tokenHash);
    if (!session || session.revokedAt !== null || session.expiresAt <= runtime.now()) return null;
    const actor = employeeById(day.state, session.employeeId);
    return actor ? { actor, tokenHash } : null;
  }

  /** Off switch, unfinished adapters and unexpected problems, in one place. */
  async function guarded(work: () => Promise<Response>): Promise<Response> {
    if (!runtime.config().enabled) return json(404, { error: "Not found." });
    try {
      return await work();
    } catch (error) {
      if (error instanceof NotEnabledError) return json(501, { error: error.message });
      if (error instanceof Error && error.name === "DispatchStoreNotConfiguredError") {
        return json(503, { error: "The dispatch database is not set up for this deployment." });
      }
      console.error("dispatch api", error instanceof Error ? error.message : error);
      return json(500, { error: "Unexpected problem." });
    }
  }

  async function readJson(req: Request, limit: number): Promise<unknown> {
    const text = await req.text();
    if (text.length > limit) return undefined;
    try {
      return JSON.parse(text);
    } catch {
      return undefined;
    }
  }

  return {
    signIn: (req: Request) => guarded(async () => {
      // Slow down password guessing: 10 sign-in attempts per minute per address.
      const limited = rateLimit(req, { scope: "dispatch-v1-session-sign-in", limit: 10, windowMs: 60 * 1000 });
      if (limited) return limited;
      const refused = () => json(401, { error: "Check your username and password." });
      const body = await readJson(req, 4096);
      if (typeof body !== "object" || body === null) return refused();
      const form = body as Record<string, unknown>;
      if (typeof form.username !== "string" || typeof form.password !== "string") return refused();
      const account = await runtime.accounts.verify(form.username, form.password);
      if (!account) return refused();
      const day = await loadToday();
      const person = employeeById(day.state, account.employeeId);
      if (!person) return refused();
      const token = randomBytes(32).toString("base64url");
      const now = runtime.now();
      const expiresAt = now + runtime.config().sessionTtlMs;
      const clean = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim().slice(0, 120) : null);
      await store.createSession({
        tokenHash: hashDispatchToken(token), employeeId: person.id, role: person.role,
        deviceId: clean(form.deviceId), deviceLabel: clean(form.deviceLabel), createdAt: now, expiresAt,
      });
      return json(200, { ok: true, sessionToken: token, driver: { id: person.id, name: person.name }, role: person.role, expiresAt });
    }),

    signOut: (req: Request) => guarded(async () => {
      const session = await signedIn(req, await loadToday());
      if (!session) return signInAgain();
      await store.revokeSession(session.tokenHash, runtime.now());
      return json(200, { ok: true });
    }),

    snapshot: (req: Request) => guarded(async () => {
      const day = await loadToday();
      const session = await signedIn(req, day);
      if (!session) return signInAgain();
      const view = scopeFor(day.state, session.actor);
      view.generatedAt = runtime.now();
      return json(200, view);
    }),

    events: (req: Request) => guarded(async () => {
      let day = await loadToday();
      const session = await signedIn(req, day);
      if (!session) return signInAgain();
      const key = req.headers.get("idempotency-key")?.trim() ?? "";
      if (!key) return json(400, { error: "Idempotency-Key is required." });
      if (key.length > 200) return json(400, { error: "Idempotency-Key is too long." });
      // A key seen before changes nothing and answers as it did the first time, marked as a repeat.
      const repeat = async () => {
        const first = await store.findEvent(key);
        return first ? json(first.status, { ...first.body, duplicate: true }) : null;
      };
      const seen = await repeat();
      if (seen) return seen;
      const event = parseEvent(await readJson(req, MAX_EVENT_BYTES));
      if (!event) return json(400, { error: "The change could not be read." });

      for (let attempt = 1; attempt <= COMMIT_ATTEMPTS; attempt++) {
        // The person may have been moved or removed since the request began.
        const actor = employeeById(day.state, session.actor.id);
        if (!actor) return signInAgain();
        let next;
        try {
          next = applyEvent(day.state, event, key, actor);
        } catch (error) {
          if (error instanceof RuleError) return json(error.httpStatus, { error: error.message });
          throw error;
        }
        const answer = { status: 200, body: { ok: true, duplicate: false } };
        const result = await store.commitEvent({ date: day.date, expectedVersion: day.version, state: next, key, actorId: actor.id, event, answer });
        if (result === "duplicate") return (await repeat()) ?? json(200, { ok: true, duplicate: true });
        if (result === "ok") {
          await recordRequests(day.date, day.state, next);
          return json(200, answer.body);
        }
        // Someone else saved first: work from their version and try again.
        await new Promise((resolve) => setTimeout(resolve, Math.random() * 10 * attempt));
        day = await loadToday();
      }
      return json(503, { error: "The day is busy. Try again shortly." }, { "Retry-After": "2" });
    }),

    media: (req: Request, id: string) => guarded(async () => {
      const day = await loadToday();
      const session = await signedIn(req, day);
      if (!session) return signInAgain();
      if (!SAFE_ID.test(id)) return json(400, { error: "That file name cannot be used." });
      const body = await readJson(req, Math.ceil(MAX_MEDIA_BYTES / 3) * 4 + 1024);
      const form = typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
      const { contentType, data } = form;
      if (typeof contentType !== "string" || !MEDIA_TYPES.includes(contentType) || typeof data !== "string"
        || !data || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) {
        return json(400, { error: "The file could not be read." });
      }
      const bytes = Buffer.from(data, "base64");
      if (bytes.length === 0 || bytes.length > MAX_MEDIA_BYTES) return json(400, { error: "The file could not be read." });
      // Only a description is kept here. The image itself is not stored by this staging API.
      await store.saveMedia({
        id, contentType, byteSize: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex"),
        uploadedBy: session.actor.id, date: day.date, at: runtime.now(),
      });
      return json(200, { ok: true });
    }),

    agreement: (req: Request, orderRef: string) => guarded(async () => {
      const day = await loadToday();
      const session = await signedIn(req, day);
      if (!session) return signInAgain();
      const job = day.state.jobs.find((candidate) => candidate.orderRef === orderRef);
      if (!job) return json(404, { error: "No such order." });
      if (!scopeFor(day.state, session.actor).jobs.some((candidate) => candidate.orderRef === orderRef)) {
        return json(403, { error: "This order is not assigned to you." });
      }
      if (!job.documents.agreementAvailable) return json(404, { error: "No agreement is on file." });
      const document = await runtime.documents.agreement(job, day.state);
      return json(200, { contentType: document.contentType, data: Buffer.from(document.bytes).toString("base64") });
    }),
  };

  /** Hands new message and payment-link requests to their adapters, which only write them down. */
  async function recordRequests(date: string, before: StoredDay["state"], after: StoredDay["state"]) {
    try {
      const { communications, paymentLinks } = requestsFrom(before, after);
      for (const request of communications) await runtime.communications.request({ ...request, id: `${date}:${request.id}`, date });
      for (const request of paymentLinks) await runtime.paymentLinks.request({ ...request, id: `${date}:${request.id}`, date });
    } catch (error) {
      // The day itself already holds the request; this second record is a convenience.
      console.error("dispatch api: request log", error instanceof Error ? error.message : error);
    }
  }
}
