import { calculateInvoiceTotals, type BookingInvoice } from "../invoices/shared";
import { adjustedCardTotal, formatPaymentAmount, SWIPESIMPLE_RENTAL_PAYMENT_URL } from "./swipesimple";

// A posted payment and offsetting adjustment can net to zero.
export function rentalPaymentHistoryClear(entries: readonly { status: string }[]): boolean {
  return entries.every(entry => entry.status === "voided");
}

// Only include the existing rental processor in a staff-approved card order.
// Never invite full payment against a partial payment or a changed invoice.
export async function rentalCardInstructions(
  action: string,
  method: string | null,
  bookingId: string,
  approved: number | null,
  load: (kind:"rental",id:string,approval:true)=>Promise<BookingInvoice|null>,
): Promise<string|null> {
  if (action !== "confirm" || method !== "Card" || !approved || !Number.isFinite(approved) || approved <= 0) return null;
  try {
    const invoice = await load("rental",bookingId,true);
    if (!invoice || invoice.kind !== "rental" || String(invoice.bookingId) !== bookingId ||
        !("rentalPaymentClear" in invoice) || invoice.rentalPaymentClear !== true ||
        invoice.paymentsReceived !== 0 || calculateInvoiceTotals(invoice).balanceDue !== approved) return null;
    return [
      "If you have already paid, please do not pay again.",
      "To pay the entire rental by card, enter booking number " + bookingId +
      " and the base amount of " + formatPaymentAmount(approved) + ".",
      "SwipeSimple adds 3% for a card total of " + formatPaymentAmount(adjustedCardTotal(approved)) + ".",
      SWIPESIMPLE_RENTAL_PAYMENT_URL,
    ].join("\n");
  } catch {
    // An unavailable ledger cannot authorize a request for payment.
    return null;
  }
}
