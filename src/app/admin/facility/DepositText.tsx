import { mobile } from "@/lib/facility-parties/reminders/signalwire";
import type { AdminFacilityBooking } from "@/lib/admin/operations";
import { SWIPESIMPLE_FACILITY_DEPOSIT_URL, FACILITY_DEPOSIT_AMOUNT } from "@/lib/payments/swipesimple";

type Party = Pick<AdminFacilityBooking, "phone" | "total" | "startTime" | "status" | "paymentEntries" | "depositPaidOverride">;

export function depositDraft(party: Party) {
  if (!SWIPESIMPLE_FACILITY_DEPOSIT_URL) return null;
  const to = mobile(party.phone);
  if (!to || party.status !== "pending" || !(Date.parse(party.startTime) > Date.now()) ||
      party.depositPaidOverride || !(Number(party.total) >= FACILITY_DEPOSIT_AMOUNT) ||
      party.paymentEntries.some(entry => entry.status !== "voided")) return null;
  const message = `Jumping Jax: Pay your $${FACILITY_DEPOSIT_AMOUNT} facility party deposit here if you haven't paid yet. ${SWIPESIMPLE_FACILITY_DEPOSIT_URL}`;
  return { to, message };
}

export function DepositText({ booking }: { booking: Party }) {
  const draft = depositDraft(booking);
  if (!draft) return null;
  return (
    <details className="max-w-sm rounded-xl border border-sky-300 bg-sky-50 p-3 text-sm text-sky-950 print:hidden">
      <summary className="cursor-pointer font-bold">Text $50 deposit link</summary>
      <p className="my-2">Confirm the caller wants a text at {draft.to} and hasn’t paid. Have them enter card details on SwipeSimple.</p>
      <textarea aria-label="Deposit text to copy" className="w-full rounded-lg bg-white p-2 text-sm" rows={5} readOnly value={draft.message} />
      <a className="block rounded-lg bg-sky-900 px-4 py-3 text-center font-bold text-white" href={`sms:${draft.to}?body=${encodeURIComponent(draft.message)}`}>Open text draft</a>
      <p className="mt-2">Review and send in Messages, or copy the text above. Verify the receipt before marking the deposit paid.</p>
    </details>
  );
}
