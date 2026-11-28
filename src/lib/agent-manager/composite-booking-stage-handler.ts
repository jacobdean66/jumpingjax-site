import { buildStagedCompositeBookingIntent } from "./composite-booking-intent";
import type { CompositeBookingRequest } from "./composite-booking";

type Staged = Extract<ReturnType<typeof buildStagedCompositeBookingIntent>, { ok: true }>;
type Blocks = Parameters<typeof buildStagedCompositeBookingIntent>[1];

export type CompositeBookingStageDependencies = {
  verify: () => Promise<{ ok: true; identity: { id: string } } | { ok: false }>;
  guard: (request: Request) => Response | null;
  parse: (value: unknown) => CompositeBookingRequest | null;
  loadBlocks: () => Promise<Blocks>;
  build: typeof buildStagedCompositeBookingIntent;
  persist: (intent: Staged["intent"], ownerId: string) => Promise<unknown>;
};

export async function handleCompositeBookingStage(request: Request, deps: CompositeBookingStageDependencies): Promise<Response> {
  const auth = await deps.verify();
  if (!auth.ok) return Response.json({ ok: false, error: "Owner authorization required." }, { status: 401 });
  const rejected = deps.guard(request);
  if (rejected) return rejected;
  const body = deps.parse(await request.json().catch(() => null));
  if (!body) return Response.json({ ok: false, error: "Invalid bounded booking request." }, { status: 400 });

  try {
    const existingBlocks = await deps.loadBlocks();
    const staged = deps.build(body, existingBlocks);
    if (!staged.ok) return Response.json({ ok: false, status: staged.status, reasons: staged.reasons }, { status: 409 });
    const intent = await deps.persist(staged.intent, auth.identity.id);
    return Response.json({
      ok: true, intent, transactionKey: staged.intent.transactionKey,
      approvalRequired: true, bookingWrites: 0, externalCalendarWrites: 0,
      customerMessages: 0, paymentWrites: 0, aiInvocations: 0,
    });
  } catch {
    return Response.json({ ok: false, error: "Booking intent could not be staged safely." }, { status: 503 });
  }
}
