import { createHash, timingSafeEqual } from "node:crypto";
import { handleReceptionistBookingStage } from "@/lib/agent-manager/receptionist-booking-stage-handler";
import { loadLiveCompositeAvailabilityBlocks } from "@/lib/agent-manager/composite-availability-service";
import { buildStagedCompositeBookingIntent } from "@/lib/agent-manager/composite-booking-intent";
import { persistCompositeBookingIntent } from "@/lib/agent-manager/composite-booking-intent-service";
import { parseCompositeBookingRequest } from "@/lib/agent-manager/composite-booking-request";
import { rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request: Request) {
  const token = process.env.RECEPTIONIST_BOOKING_STAGE_TOKEN?.trim();
  if (!token || !/^[A-Za-z0-9_-]{43,128}$/.test(token)) {
    return Response.json({ ok: false, error: "Booking stage integration is not configured." }, { status: 503 });
  }
  const digest = (value: string) => createHash("sha256").update(value).digest();
  const authorized = timingSafeEqual(digest(request.headers.get("authorization") ?? ""), digest(`Bearer ${token}`));
  if (!authorized) return Response.json({ ok: false, error: "Authorization required." }, { status: 401 });
  const limited = rateLimit(request, { scope: "receptionist-booking-stage", limit: 12, windowMs: 60000 });
  if (limited) return limited;
  const ownerId = process.env.RECEPTIONIST_BOOKING_STAGE_OWNER_ID?.trim() ?? null;
  return handleReceptionistBookingStage(request, {
    authorized: () => true,
    parse: parseCompositeBookingRequest,
    loadBlocks: loadLiveCompositeAvailabilityBlocks,
    build: buildStagedCompositeBookingIntent,
    persist: persistCompositeBookingIntent,
    pendingIntentEnabled: process.env.RECEPTIONIST_BOOKING_STAGE_ENABLED === "1",
    ownerId: ownerId && uuid.test(ownerId) ? ownerId : null,
  });
}
