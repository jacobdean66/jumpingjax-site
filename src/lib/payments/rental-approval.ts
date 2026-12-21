import { calculateInvoiceTotals, type BookingInvoice } from "../invoices/shared";
import { adjustedCardTotal, formatPaymentAmount } from "./swipesimple";

// Only show payment instructions in a staff-approved card order.
// Never invite full payment against a partial payment or a changed invoice.
export async function rentalCardInstructions(
  action: string,
  method: string | null,
  bookingId: string,
  approved: number | null,
  load: (kind:"rental",id:string)=>Promise<BookingInvoice|null>,
): Promise<string|null> {
  if (action !== "confirm" || method !== "Card" || !approved || !Number.isFinite(approved) || approved <= 0) return null;
  try {
    const invoice = await load("rental",bookingId);
    if (!invoice || invoice.kind !== "rental" || String(invoice.bookingId) !== bookingId ||
        invoice.paymentsReceived !== 0 || calculateInvoiceTotals(invoice).balanceDue !== approved) return null;
    return [
      "If you have already paid, please do not pay again.",
      "For booking number " + bookingId + ", the approved rental amount is " + formatPaymentAmount(approved) + ".",
      "With the 3% card adjustment the total is " + formatPaymentAmount(adjustedCardTotal(approved)) + ".",
      "Contact Jumping Jax for payment instructions at https://jumpingjaxllc.com/contact. Never send card details by message.",
    ].join("\n");
  } catch {
    // An unavailable ledger cannot authorize a request for payment.
    return null;
  }
}
