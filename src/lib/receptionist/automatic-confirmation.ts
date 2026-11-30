import { createHmac, timingSafeEqual } from "node:crypto";

export function facilityAutomationAccess(request: Request, env: Record<string, string | undefined>) {
  if (!request.headers.has("x-jjx-receptionist-submit")) return { automated: false } as const;
  const supplied = request.headers.get("x-jjx-receptionist-submit") ?? "";
  const shared = env.COMMAND_CENTER_JAX_TOKEN?.trim();
  // A purpose-only credential keeps Preview builds from needing the broad production shared secret.
  // Production can continue deriving the same purpose HMAC from its existing server secret.
  const expected = env.RECEPTIONIST_BOOKING_SUBMIT_TOKEN !== undefined
    ? env.RECEPTIONIST_BOOKING_SUBMIT_TOKEN.trim()
    : shared ? createHmac("sha256", shared).update("jumpingjax-receptionist-booking-submit-v1").digest("base64url") : null;
  if (!expected || !/^[A-Za-z0-9_-]{43}$/.test(expected) || !/^[A-Za-z0-9_-]{43}$/.test(supplied) || !timingSafeEqual(Buffer.from(supplied), Buffer.from(expected))) {
    return { automated: false, rejection: { status: 401, error: "Invalid receptionist submission credential." } } as const;
  }
  if (env.RECEPTIONIST_FACILITY_AUTO_CONFIRM_ENABLED !== "1") {
    return { automated: false, rejection: { status: 503, error: "Automatic facility confirmation is not enabled." } } as const;
  }
  return { automated: true } as const;
}

export type AutomaticFacilityOutcome = {
  bookingStatus: "confirmed" | "pending" | "unverified";
  automaticConfirmation: "confirmed" | "requires_reconciliation";
  confirmationSideEffectsVerified: boolean | null;
};
export async function finalizeFacilityBooking(input: {
  bookingId: string;
  loadStatus: (id: string) => Promise<string | null>;
  confirm: (id: string) => Promise<Response>;
  loadSideEffects?: (id: string) => Promise<{ calendar_status: string; decision_email_status: string } | null>;
}): Promise<AutomaticFacilityOutcome> {
  const unknown = { bookingStatus: "unverified", automaticConfirmation: "requires_reconciliation", confirmationSideEffectsVerified: null } as const;
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(input.bookingId)) return unknown;
  async function verifiedEffects(): Promise<boolean | null> {
    if (!input.loadSideEffects) return null;
    try {
      const saved = await input.loadSideEffects(input.bookingId);
      if (!saved) return null;
      if (!["sent", "failed", "pending", "not_required"].includes(saved.calendar_status) || !["sent", "failed", "pending", "not_required"].includes(saved.decision_email_status)) return null;
      return saved.calendar_status === "sent" && saved.decision_email_status === "sent";
    } catch { return null; }
  }
  try {
    const before = await input.loadStatus(input.bookingId);
    if (before === "confirmed") return { bookingStatus: "confirmed", automaticConfirmation: "confirmed", confirmationSideEffectsVerified: await verifiedEffects() };
    if (before !== "pending") return unknown;
    try { await input.confirm(input.bookingId); } catch { /* Read the saved status once; never resend the mutation. */ }
    const after = await input.loadStatus(input.bookingId);
    if (after === "confirmed") return { bookingStatus: "confirmed", automaticConfirmation: "confirmed", confirmationSideEffectsVerified: await verifiedEffects() };
    return after === "pending" ? { ...unknown, bookingStatus: "pending" } : unknown;
  } catch { return unknown; }
}

export function reviewedFacilityTotalMatches(reviewed: unknown, current: number): boolean {
  if (typeof reviewed !== "number" || !Number.isFinite(reviewed) || reviewed < 0 || !Number.isFinite(current) || current < 0) return false;
  const cents = Math.round(reviewed * 100);
  return Number.isSafeInteger(cents) && Math.abs(reviewed * 100 - cents) < 0.000001 && cents === Math.round(current * 100);
}
