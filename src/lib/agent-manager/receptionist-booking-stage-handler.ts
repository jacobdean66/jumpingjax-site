import { buildStagedCompositeBookingIntent } from "./composite-booking-intent";
import type { CompositeBookingRequest } from "./composite-booking";

type Blocks = Parameters<typeof buildStagedCompositeBookingIntent>[1];
type Staged = Extract<ReturnType<typeof buildStagedCompositeBookingIntent>, { ok: true }>;

export type ReceptionistBookingStageDependencies = {
  authorized: (request: Request) => boolean;
  parse: (value: unknown) => CompositeBookingRequest | null;
  loadBlocks: () => Promise<Blocks>;
  build: typeof buildStagedCompositeBookingIntent;
  persist: (intent: Staged["intent"], ownerId: string) => Promise<unknown>;
  pendingIntentEnabled: boolean;
  ownerId: string | null;
};

const reply = (status: number, value: unknown) => Response.json(value, {
  status, headers: { "Cache-Control": "no-store" },
});

async function boundedBody(request: Request): Promise<string | null> {
  if (!request.body) return null;
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 8192) { await reader.cancel(); return null; }
      chunks.push(value);
    }
    return new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks));
  } catch { return null; }
  finally { reader.releaseLock(); }
}

export async function handleReceptionistBookingStage(
  request: Request,
  deps: ReceptionistBookingStageDependencies,
): Promise<Response> {
  if (!deps.authorized(request)) return reply(401, { ok: false, error: "Authorization required." });
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return reply(415, { ok: false, error: "JSON request required." });
  }
  const raw = await boundedBody(request);
  if (raw === null) return reply(413, { ok: false, error: "Request body missing, invalid, or too large." });
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return reply(400, { ok: false, error: "Invalid JSON." }); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return reply(400, { ok: false, error: "Invalid request." });
  const input = body as Record<string, unknown>;
  if (Object.keys(input).sort().join(",") !== "mode,request" ||
      (input.mode !== "synthetic_preview" && input.mode !== "owner_pending_intent")) {
    return reply(400, { ok: false, error: "Choose a bounded booking stage mode." });
  }
  if (input.mode === "owner_pending_intent" && (!deps.pendingIntentEnabled || !deps.ownerId)) {
    return reply(403, { ok: false, error: "Owner pending-intent staging is disabled." });
  }
  const parsed = deps.parse(input.request);
  if (!parsed) return reply(400, { ok: false, error: "Invalid bounded booking request." });
  try {
    const staged = deps.build(parsed, await deps.loadBlocks());
    if (!staged.ok) return reply(409, { ok: false, status: staged.status, reasons: staged.reasons });
    const common = {
      ok: true, transactionKey: staged.intent.transactionKey,
      approvalRequired: true, bookingWrites: 0, externalCalendarWrites: 0,
      customerMessages: 0, paymentWrites: 0, aiInvocations: 0,
    };
    if (input.mode === "synthetic_preview") return reply(200, {
      ...common, mode: "synthetic_preview", persisted: false,
      status: staged.intent.status, services: staged.intent.services,
    });
    const intent = await deps.persist(staged.intent, deps.ownerId!);
    return reply(200, { ...common, mode: "owner_pending_intent", persisted: true, intent });
  } catch {
    return reply(503, { ok: false, error: "Booking intent could not be staged safely." });
  }
}
