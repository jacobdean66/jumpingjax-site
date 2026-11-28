import "server-only";
import { createServiceRoleClient } from "@/lib/supabase/admin";
import { calculateInvoiceTotals, createTestInvoice } from "@/lib/invoices/shared";
import { invoiceEmailHtml, loadBookingInvoice, markInvoiceEmailed, saveBookingInvoice } from "@/lib/invoices/store";
import { loadAgreementHistory, customerAgreementPath } from "@/lib/rental-agreements/store";
import { loadAgreementHistoryForBookings, loadAgreementById } from "@/lib/facility-parties/agreement-store";
import { agreementToken } from "@/lib/facility-parties/agreement";
import { sendDurableBookingEmail } from "@/lib/bookings/durable-email";
import type { DocumentReference, VerifiedDocument } from "./document-workflow";

const origin = "https://jumpingjaxllc.com";
export function validReference(value: unknown): value is DocumentReference {
  if (!value || typeof value !== "object") return false;
  const ref = value as DocumentReference;
  return ["rental", "facility"].includes(ref.kind) && ["invoice", "agreement"].includes(ref.document) &&
    typeof ref.bookingId === "string" && /^[a-zA-Z0-9-]{1,100}$/.test(ref.bookingId) &&
    (ref.synthetic === undefined || typeof ref.synthetic === "boolean") &&
    (ref.agreementId === undefined || /^[a-zA-Z0-9-]{1,100}$/.test(ref.agreementId));
}
export async function loadDocument(reference: DocumentReference): Promise<VerifiedDocument> {
  if (!validReference(reference)) throw Error("Choose a valid rental or facility booking.");
  if (reference.synthetic) {
    if (!["syn-qa-rental", "syn-qa-facility"].includes(reference.bookingId)) throw Error("Choose a synthetic test booking.");
    const invoice = { ...createTestInvoice(), kind: reference.kind, bookingId: reference.bookingId, customerName: "Test Customer", customerEmail: "customer@example.com" };
    return {
      reference, customerName: invoice.customerName, customerEmail: invoice.customerEmail,
      label: "SYNTHETIC " + reference.document + " " + reference.bookingId,
      reviewUrl: origin + "/admin/invoices/demo/print",
      subject: "Synthetic Jumping Jax " + reference.document,
      text: reference.document === "invoice" ? "Synthetic invoice. " + JSON.stringify(calculateInvoiceTotals(invoice))
        : "Synthetic unsigned agreement for workflow testing. This is a fictional document.",
      ...(reference.document === "invoice" ? { html: invoiceEmailHtml(invoice) } : {}),
      verification: { syntheticOnly: true, invoice, totals: calculateInvoiceTotals(invoice) },
    };
  }
  const invoice = await loadBookingInvoice(reference.kind, reference.bookingId);
  if (!invoice || invoice.kind !== reference.kind || invoice.bookingId !== reference.bookingId) throw Error("The booking and invoice could not be verified.");
  const emailField = reference.kind === "rental" ? "customer_email" : "email";
  const booking = await createServiceRoleClient().from(reference.kind === "rental" ? "bookings" : "facility_bookings")
    .select("id," + emailField).eq("id", reference.bookingId).single();
  if (booking.error || !booking.data) throw Error("The booking recipient could not be verified.");
  const bookingEmail = String((booking.data as unknown as Record<string, unknown>)[emailField] ?? "");
  const totals = calculateInvoiceTotals(invoice);
  if (![totals.total, totals.balanceDue, invoice.paymentsReceived].every(Number.isFinite)) throw Error("The invoice totals could not be verified.");
  const common = { reference, customerName: invoice.customerName, customerEmail: bookingEmail };
  if (reference.document === "invoice") return {
    ...common, label: invoice.invoiceNumber,
    reviewUrl: origin + "/admin/invoices/" + reference.kind + "/" + reference.bookingId,
    subject: "Jumping Jax invoice " + invoice.invoiceNumber,
    text: "Jumping Jax invoice " + invoice.invoiceNumber + ". Booking " + reference.bookingId +
      ". Event " + invoice.eventDate + ". Total $" + totals.total.toFixed(2) +
      ". Payments $" + invoice.paymentsReceived.toFixed(2) + ". Balance $" + totals.balanceDue.toFixed(2) + ".",
    html: invoiceEmailHtml(invoice),
    verification: { invoice, totals },
  };
  let agreement: unknown;
  let path: string;
  if (reference.kind === "rental") {
    const history = (await loadAgreementHistory([reference.bookingId])).get(reference.bookingId) ?? [];
    const chosen = reference.agreementId ? history.find(row => row.id === reference.agreementId) : history.find(row => row.status !== "superseded");
    if (!chosen) throw Error("No existing rental agreement was found. Staff must prepare it first.");
    agreement = chosen;
    path = customerAgreementPath(chosen.id);
  } else {
    const { agreementMap } = await loadAgreementHistoryForBookings([reference.bookingId]);
    const history = agreementMap.get(reference.bookingId) ?? [];
    const chosen = reference.agreementId ? history.find(row => row.id === reference.agreementId) : history.find(row => row.status !== "superseded");
    if (!chosen) throw Error("No existing facility agreement was found. Staff must prepare it first.");
    agreement = await loadAgreementById({ bookingId: reference.bookingId, agreementId: chosen.id });
    if (!agreement) throw Error("The facility agreement could not be verified.");
    path = "/facility-party-agreement/" + agreementToken(chosen.id);
  }
  const url = origin + path;
  return {
    ...common, label: reference.kind + " agreement for " + reference.bookingId,
    reviewUrl: url, subject: "Your Jumping Jax " + reference.kind + " agreement",
    text: "Hi " + invoice.customerName + ",\n\nYour booking reference is " + reference.bookingId +
      ".\nPlease view your agreement and its signature status here:\n" + url +
      "\n\nJumping Jax · 864-933-1420",
    verification: { agreement, bookingId: reference.bookingId, customerEmail: bookingEmail },
  };
}
export async function searchBookings(input: { kind?: unknown; field?: unknown; query?: unknown }) {
  if (input.kind !== "rental" && input.kind !== "facility") throw Error("Choose rental or facility.");
  if (!["name", "email", "id"].includes(String(input.field)) ||
      typeof input.query !== "string" || input.query.trim().length < 2 || input.query.length > 100) throw Error("Search by name, email or booking ID.");
  const rental = input.kind === "rental";
  const email = rental ? "customer_email" : "email";
  let query = createServiceRoleClient().from(rental ? "bookings" : "facility_bookings")
    .select(rental ? "id,customer_name,customer_email,event_date,status" : "id,customer_name,email,readable_date,start_time,status");
  if (input.field === "id") query = query.eq("id", input.query.trim());
  else query = query.ilike(input.field === "email" ? email : "customer_name", "%" + input.query.trim().replace(/[%_\\]/g, "\\$&") + "%");
  // Past and cancelled bookings remain searchable.
  const { data, error } = await query.order(rental ? "event_date" : "start_time", { ascending: false }).order("id").limit(21).returns<Record<string, unknown>[]>();
  if (error) throw Error("Booking search is unavailable.");
  return { matches: (data ?? []).slice(0, 20).map(row => ({ ...row, id: String(row.id) })), more: (data?.length ?? 0) > 20, kind: input.kind };
}
export async function assertNoUnresolvedDocumentSend(reference: DocumentReference) {
  const { data, error } = await createServiceRoleClient().from("booking_notification_outbox")
    .select("status,last_error_class").eq("booking_kind", reference.kind).eq("booking_id", reference.bookingId)
    .eq("purpose", "receptionist_" + reference.document).in("status", ["pending", "failed"]);
  if (error) throw Error("Prior email state could not be verified.");
  if ((data ?? []).some(row => row.status === "pending" ||
      ["email_network_error", "email_status_write_failed"].includes(row.last_error_class))) {
    throw Error("A prior email needs reconciliation before creating a new send request.");
  }
}
export async function deliverDocument(input: { document: VerifiedDocument; recipient: string; messageKey: string }) {
  if (input.document.reference.document === "invoice") {
    const invoice = input.document.verification.invoice as Parameters<typeof saveBookingInvoice>[0];
    await saveBookingInvoice(invoice);
  }
  const result = await sendDurableBookingEmail({
    supabase: createServiceRoleClient(), messageKey: input.messageKey,
    kind: input.document.reference.kind, bookingId: input.document.reference.bookingId,
    purpose: "receptionist_" + input.document.reference.document,
    to: input.recipient, subject: input.document.subject, text: input.document.text, html: input.document.html,
  });
  if (result.error) throw Error("Email acceptance could not be confirmed. Reconcile this same request before sending again.");
  if (input.document.reference.document === "invoice") {
    await markInvoiceEmailed(input.document.reference.kind, input.document.reference.bookingId);
  }
}
