import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { verifyAdminAccess } from "@/lib/admin/session";
import { sendDurableBookingEmail } from "@/lib/bookings/durable-email";
import {
  FACILITY_DEPOSIT_CENTS,
  dollarsToCents,
  formatCents,
  processingFeeCents, swipePurpose,
  remainingBookingBalanceCents,
  sumBookingPaymentCents,
  type BookingPaymentKind,
  type BookingPaymentMethod,
} from "@/lib/payments/booking-payments";
import { bookingPaymentReferenceConflictMessage } from "@/lib/payments/booking-payment-reference-conflict";
import { rateLimit } from "@/lib/rate-limit";
import { createServiceRoleClient } from "@/lib/supabase/admin";

const METHODS = new Set<BookingPaymentMethod>([
  "card",
  "cash",
  "check",
  "other",
]);

function validBookingId(value: string): boolean {
  return /^[a-zA-Z0-9-]{1,80}$/.test(value);
}

function validEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export async function POST(
  req: Request,
  context: { params: Promise<{ kind: string; id: string }> },
) {
  const limited = rateLimit(req, {
    scope: "admin-booking-payment",
    limit: 80,
    windowMs: 60 * 60 * 1000,
  });
  if (limited) return limited;

  const auth = await verifyAdminAccess();
  if (!auth.ok) {
    return NextResponse.json(
      { ok: false, message: "Admin authentication required." },
      { status: 401 },
    );
  }

  const { kind: rawKind, id } = await context.params;
  if ((rawKind !== "facility" && rawKind !== "rental") || !validBookingId(id)) {
    return NextResponse.json(
      { ok: false, message: "Invalid booking." },
      { status: 400 },
    );
  }
  const kind = rawKind as BookingPaymentKind;
  const body = (await req.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;
  const method =
    typeof body?.paymentMethod === "string" ? body.paymentMethod : "";
  const paymentMethod = METHODS.has(method as BookingPaymentMethod)
    ? (method as BookingPaymentMethod)
    : null;
  const amountCents = dollarsToCents(body?.amount);
  const reference =
    typeof body?.reference === "string"
      ? body.reference.trim().slice(0, 120) || null
      : null;
  const sendReceipt = body?.sendReceipt === true;
  const requestId = typeof body?.requestId === "string" ? body.requestId : "";
  const payerName = typeof body?.payerName === "string" ? body.payerName.trim().slice(0,160) : "";
  const paidAt = typeof body?.paidAt === "string" ? body.paidAt : "";
  const automatic = paymentMethod === "card" && (body?.paymentPurpose == null || body.paymentPurpose === "");
  let purpose = automatic ? swipePurpose(amountCents) : typeof body?.paymentPurpose === "string" ? body.paymentPurpose : "";
  if (!/^[a-f0-9-]{36}$/i.test(requestId) || !payerName || !Number.isFinite(Date.parse(paidAt)) || Date.parse(paidAt) > Date.now() + 300000 || !["deposit","payment","balance"].includes(purpose) || (paymentMethod === "card" && !reference)) {
    return NextResponse.json({ok:false,message:"Enter the payer, actual payment date, purpose, and approved card receipt number. Refresh the page if needed."},{status:400});
  }
  if (!paymentMethod || !amountCents) {
    return NextResponse.json(
      { ok: false, message: "Enter a valid payment amount and method." },
      { status: 400 },
    );
  }
  if (kind === "facility" && purpose === "deposit" && amountCents !== FACILITY_DEPOSIT_CENTS) {
    return NextResponse.json(
      { ok: false, message: "Facility deposits must be recorded as $50.00." },
      { status: 400 },
    );
  }

  const supabase = createServiceRoleClient();
  const bookingTable = kind === "facility" ? "facility_bookings" : "bookings";
  const emailColumn = kind === "facility" ? "email" : "customer_email";
  const { data: booking, error: bookingError } = await supabase
    .from(bookingTable)
    .select(`id, customer_name, ${emailColumn}, total`)
    .eq("id", id)
    .maybeSingle<{
      id: string | number;
      customer_name: string | null;
      email?: string | null;
      customer_email?: string | null;
      total: number | string | null;
    }>();
  if (bookingError) {
    return NextResponse.json(
      { ok: false, message: "Could not load this booking." },
      { status: 503 },
    );
  }
  if (!booking) {
    return NextResponse.json(
      { ok: false, message: "Booking not found." },
      { status: 404 },
    );
  }

  const customerEmail =
    (kind === "facility" ? booking.email : booking.customer_email)?.trim() ||
    null;
  let feeCents = processingFeeCents(amountCents, paymentMethod);
  if (paymentMethod === "card" && amountCents === FACILITY_DEPOSIT_CENTS) {
    const { data: receipt, error } = await supabase.from("swipesimple_transaction_imports")
      .select("amount_cents,reference,review_note").eq("transaction_number", reference).maybeSingle();
    const { data: mobile, error: mobileError } = await supabase.from("mobile_payment_receipts")
      .select("amount_cents,processing_fee_cents,payment_purpose").eq("processor_reference", reference).maybeSingle();
    if (error || mobileError) return NextResponse.json({ ok: false, message: "Could not verify the receipt. Retry before saving." }, { status: 503 });
    if (receipt?.amount_cents === amountCents) feeCents = 0;
    if (mobile?.amount_cents === amountCents) feeCents = mobile.processing_fee_cents;
    if (automatic) purpose = mobile?.payment_purpose ?? swipePurpose(amountCents, [receipt?.review_note, receipt?.reference].join(" | "));
  }
  const {data: entry, error: insertError} = await supabase.rpc("record_booking_payment_v2", {p_payment: {
    booking_kind:kind, booking_id:id, payment_method:paymentMethod, amount_cents:amountCents,
    processing_fee_cents:feeCents, processor_reference:reference, recorded_by:auth.identity.name,
    payer_name:payerName, paid_at:paidAt, payment_purpose:purpose, request_id:requestId,
    receipt_email:sendReceipt && customerEmail && validEmail(customerEmail) ? customerEmail : null,
  }});
  if (!insertError && entry?.outcome === "reference_exists") {
    // The finance RPC checks receipt references across the entire ledger. Inspect
    // only the matching entry's scope and status; never return its IDs or details.
    let conflict: { booking_kind: string | null; booking_id: string | null; status: string | null } | null = null;
    if (typeof entry.id === "string" && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(entry.id)) {
      const lookup = await supabase.from("booking_payment_entries")
        .select("booking_kind,booking_id,status").eq("id", entry.id).maybeSingle();
      if (!lookup.error) conflict = lookup.data;
    }
    return NextResponse.json({
      ok: false,
      message: bookingPaymentReferenceConflictMessage({ kind, id }, conflict),
    }, { status: 409 });
  }
  if (insertError || !entry || !["created","duplicate"].includes(entry.outcome)) {
    return NextResponse.json({ok:false,message:entry?.outcome === "deposit_exists" ? "A deposit is already recorded for this party. Choose Payment or Balance for an additional payment."
      : entry?.outcome === "conflict" ? "This request was already saved with different details. Reload and check payment history."
      : "Payment could not be recorded. Check payment history before retrying."},{status:insertError ? 503 : 409});
  }

  const { data: entries, error: entriesError } = await supabase
    .from("booking_payment_entries")
    .select("amount_cents,status")
    .eq("booking_kind", kind)
    .eq("booking_id", id);
  if (entriesError) {
    return NextResponse.json({ok:true,message:"Payment saved. History could not be refreshed; reload before recording another payment. No receipt was emailed."});
  }
  const paidCents = sumBookingPaymentCents(
    (entries ?? []).map((row) => ({ amountCents: Number(row.amount_cents), status: row.status })),
  );
  const total = Number(booking.total);
  const remainingCents = remainingBookingBalanceCents(
    Number.isFinite(total) ? total : null,
    paidCents,
  );

  if (sendReceipt && customerEmail) await supabase.from("booking_payment_entries").update({receipt_requested_at:new Date().toISOString()}).eq("id",entry.id);
  let receiptSent = false;
  let receiptPending = false;
  if (sendReceipt && customerEmail && validEmail(customerEmail)) {
    const paymentLabel =
      kind === "facility" ? `facility party ${purpose}` : "rental payment";
    const chargeLine =
      feeCents > 0
        ? `\nCard processing fee: ${formatCents(feeCents)}\nCard charged: ${formatCents(amountCents + feeCents)}`
        : "";
    const balanceLine =
      remainingCents === null
        ? ""
        : `\nRemaining booking balance: ${formatCents(remainingCents)}`;
    const receipt = await sendDurableBookingEmail({
      supabase,
      messageKey: `booking-payment-receipt-${entry.id}`,
      kind,
      bookingId: id,
      purpose: "payment_receipt",
      to: customerEmail,
      subject: `Jumping Jax payment receipt - booking #${id}`,
      text: `Hello ${booking.customer_name?.trim() || "there"},\n\nWe recorded your ${paymentLabel} for booking #${id}.\n\nPayment applied to your booking: ${formatCents(amountCents)}${chargeLine}${balanceLine}\nPayment method: ${paymentMethod}${reference ? `\nReference: ${reference}` : ""}\n\nThank you,\nJumping Jax`,
    });
    receiptSent = !receipt.error;
    receiptPending = receipt.error?.code === "receipt_in_progress_or_held" ||
      receipt.error?.code === "receipt_reconciliation_required" ||
      receipt.error?.code === "email_status_write_failed";
    if (!receiptSent && receipt.error?.code !== "receipt_in_progress_or_held") {
      await supabase.from("booking_payment_entries")
        .update({ receipt_error_class: receipt.error?.code || "email_failed" })
        .eq("id", entry.id).is("receipt_email_sent_at", null);
    }
    if (receiptSent) {
      await supabase
        .from("booking_payment_entries")
        .update({ receipt_email_sent_at: new Date().toISOString(), receipt_error_class: null })
        .eq("id", entry.id);
    }
  }

  revalidatePath(kind === "facility" ? "/admin/facility" : "/admin/rentals");
  revalidatePath("/admin/payments");
  return NextResponse.json({
    ok: true,
    receiptSent,
    receiptPending,
    paidCents,
    remainingCents,
    message: receiptSent
      ? "Payment recorded and receipt emailed."
      : receiptPending
        ? "Payment recorded. Check receipt status before resending."
        : sendReceipt
        ? "Payment recorded. The receipt could not be emailed."
        : "Payment recorded.",
  });
}
