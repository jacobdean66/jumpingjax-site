import "server-only";
import { applyFacilityInvoiceTotal } from "./facility-total";
import { reconcileRentalLines } from "./rental-lines";
import { rentalDatePlusDays, rentalExtraTotal, type RentalDayCharge } from "@/lib/rentals/rental-period";
import { rentalPaymentHistoryClear } from "../payments/rental-approval";
import { loadBookingPaymentMap } from "@/lib/payments/store";
import { sumBookingPaymentCents } from "@/lib/payments/booking-payments";

import { estimateRentalLineSubtotal } from "@/lib/rentals/rental-pricing-text";
import { createServiceRoleClient } from "@/lib/supabase/admin";
import {
  calculateInvoiceTotals,
  money,
  normalizeInvoice,
  type BookingInvoice,
  type InvoiceKind,
  type InvoiceLineItem,
} from "./shared";

const BUSINESS_ADDRESS = "559 Beaudrot Road, Greenwood, SC";

function clean(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function todayYmd(): string {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function rentalLines(input: {
  items: { rental_item: string; rental_name: string | null; quantity?: number; unit_price?: number | null }[];
  duration: string;
  foamDuration: string;
  spanDays: number;
  storedSubtotal: number;
}): InvoiceLineItem[] {
  if (input.items.length === 1 && (input.items[0]?.quantity ?? 1) === 1 && input.storedSubtotal > 0) {
    const item = input.items[0]!;
    return [{
      id: `rental-${item.rental_item}`,
      description: clean(item.rental_name) || item.rental_item,
      quantity: 1,
      unitPrice: input.storedSubtotal,
    }];
  }

  const lines = input.items.map((item, index) => ({
    id: `rental-${index + 1}-${item.rental_item}`,
    description: clean(item.rental_name) || item.rental_item,
    quantity: item.quantity ?? 1,
    unitPrice: item.unit_price ??
      estimateRentalLineSubtotal(
        {
          rental_item: item.rental_item,
          rental_name: item.rental_name ?? undefined,
        },
        input.duration,
        input.spanDays,
        input.foamDuration,
      ) ?? 0,
  }));

  // Historical bookings keep the charged rental subtotal as the source of
  // truth. Catalog prices can change, so absorb any difference into the final
  // booking line while preserving an editable price for every item.
  reconcileRentalLines(lines, Math.max(0, input.storedSubtotal));

  return lines;
}

function storedAddonLines(value: unknown): InvoiceLineItem[] {
  if (!value || typeof value !== "object") return [];
  const raw = value as { lines?: unknown };
  if (!Array.isArray(raw.lines)) return [];
  return raw.lines.flatMap((line, index) => {
    if (!line || typeof line !== "object") return [];
    const item = line as Record<string, unknown>;
    return [{
      id: `addon-${index + 1}`,
      description: clean(item.label) || "Party add-on",
      quantity: Math.max(1, money(item.quantity)),
      unitPrice: Math.max(0, money(item.unitPrice)),
    }];
  });
}

async function buildRentalInvoice(bookingId: string, approval = false): Promise<(BookingInvoice & { rentalPaymentClear?: boolean }) | null> {
  const supabase = createServiceRoleClient();
  const { data, error } = await supabase
    .from("bookings")
    .select("id,customer_name,customer_email,customer_phone,rental_item,rental_name,event_date,event_start_time,duration,foam_duration,span_days,rental_day_charges,event_address,requested_delivery_window,delivery_time,delivery_fee,mileage_fee,subtotal,total,setup_location,setup_surface,setup_access,setup_notes")
    .eq("id", bookingId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;

  const { data: itemRows, error: itemError } = await supabase
    .from("booking_rental_items")
    .select("rental_item,rental_name,quantity,unit_price")
    .eq("booking_id", bookingId);
  if (itemError) throw new Error(itemError.message);
  const items = ((itemRows ?? []) as { rental_item: string; rental_name: string | null; quantity?: number; unit_price?: number | null }[]);
  const effectiveItems = items.some(item => item.rental_item === data.rental_item)
    ? items
    : [{ rental_item: String(data.rental_item), rental_name: data.rental_name as string | null }, ...items];
  const dayCharges = (data.rental_day_charges ?? []) as RentalDayCharge[];
  const baseSubtotal = money(data.subtotal) - rentalExtraTotal(dayCharges);
  // Keep the offer separate from unit rates. Never distribute a promotional
  // discount over accessories that were not eligible for it.
  const quotedSubtotal = items.length && items.length === effectiveItems.length &&
    items.every(line => line.unit_price != null && Number.isFinite(line.unit_price))
    ? money(items.reduce((sum,line) => sum + Number(line.unit_price) * (line.quantity ?? 1),0))
    : baseSubtotal;
  const discount = Math.max(0, money(quotedSubtotal - baseSubtotal));
  const eventDate = String(data.event_date).slice(0, 10);
  const eventTime = clean(data.event_start_time);
  const deliveryWindow = clean(data.requested_delivery_window) || clean(data.delivery_time);
  const eventAddress = clean(data.event_address);
  const details = [
    `Reserved: ${eventDate} through ${rentalDatePlusDays(eventDate, Number(data.span_days ?? 1) - 1)} (${data.span_days ?? 1} days)`,
    eventTime ? `Event time: ${eventTime}` : "",
    deliveryWindow ? `Delivery window: ${deliveryWindow}` : "",
    clean(data.setup_location) ? `Setup location: ${clean(data.setup_location)}` : "",
    clean(data.setup_surface) ? `Surface: ${clean(data.setup_surface)}` : "",
    clean(data.setup_access) ? `Access: ${clean(data.setup_access)}` : "",
  ].filter(Boolean).join("\n");

  const history = (await loadBookingPaymentMap("rental", [bookingId], approval)).get(bookingId) ?? [];
  return {
    ...(approval ? { rentalPaymentClear: rentalPaymentHistoryClear(history) } : {}),
    kind: "rental",
    bookingId,
    invoiceNumber: `JJ-R-${bookingId}`,
    invoiceDate: todayYmd(),
    dueDate: eventDate,
    customerName: clean(data.customer_name) || "Guest",
    customerEmail: clean(data.customer_email),
    customerPhone: clean(data.customer_phone),
    billingAddress: eventAddress,
    eventDate,
    eventAddress,
    eventDetails: details,
    lineItems: [...rentalLines({
      items: effectiveItems,
      duration: clean(data.duration) || "One Day",
      foamDuration: clean(data.foam_duration),
      spanDays: data.rental_day_charges === null ? Math.max(1, money(data.span_days) || 1) : 1,
      storedSubtotal: money(baseSubtotal + discount),
    }), ...dayCharges.map(day => ({ id: `rental-extra-day-${day.day}`,
      description: `Day ${day.day} (${rentalDatePlusDays(eventDate, day.day - 1)}) — ${day.choice}`, quantity: 1, unitPrice: day.amount }))],
    deliveryFee: data.total != null && data.subtotal != null ? Math.max(0, money(Number(data.total) - Number(data.subtotal))) : money(data.delivery_fee),
    discount,
    tax: 0,
    paymentsReceived: sumBookingPaymentCents(history) / 100,
    notes: clean(data.setup_notes),
  };
}

async function buildFacilityInvoice(bookingId: string): Promise<(BookingInvoice & { staffTotalEditedAt?: string }) | null> {
  const supabase = createServiceRoleClient();
  const { data, error } = await supabase
    .from("facility_bookings")
    .select("id,customer_name,email,phone,parent_name,child_name,party_label,readable_date,readable_time,start_time,room,party_kind,facility_package_price,addon_subtotal,addon_selections,tax,total,pricing_details,notes")
    .eq("id", bookingId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;

  const addonLines = storedAddonLines(data.addon_selections);
  if (addonLines.length === 0 && money(data.addon_subtotal) > 0) {
    addonLines.push({
      id: "facility-addons",
      description: "Party add-ons",
      quantity: 1,
      unitPrice: money(data.addon_subtotal),
    });
  }
  const paymentsReceived = sumBookingPaymentCents((await loadBookingPaymentMap("facility", [bookingId])).get(bookingId) ?? []) / 100;
  const eventDate = clean(data.readable_date) || String(data.start_time).slice(0, 10);
  const invoice: BookingInvoice = {
    kind: "facility",
    bookingId,
    invoiceNumber: `JJ-F-${bookingId}`,
    invoiceDate: todayYmd(),
    dueDate: String(data.start_time).slice(0, 10),
    customerName: clean(data.customer_name) || clean(data.parent_name) || "Guest",
    customerEmail: clean(data.email),
    customerPhone: clean(data.phone),
    billingAddress: "",
    eventDate,
    eventAddress: BUSINESS_ADDRESS,
    eventDetails: [
      clean(data.readable_time),
      clean(data.room) ? `Room: ${clean(data.room)}` : "",
      clean(data.child_name) ? `Celebrating: ${clean(data.child_name)}` : "",
    ].filter(Boolean).join("\n"),
    lineItems: [
      {
        id: "facility-package",
        description: clean(data.party_label) || "Facility party package",
        quantity: 1,
        unitPrice: money(data.facility_package_price),
      },
      ...addonLines,
    ],
    deliveryFee: 0,
    discount: 0,
    tax: money(data.tax),
    paymentsReceived,
    notes: clean(data.notes),
  };
  const at = data.pricing_details?.staffTotalEdit?.at;
  return { ...(data.total === null ? invoice : applyFacilityInvoiceTotal(invoice, money(data.total), money(data.tax))), ...(typeof at === "string" ? { staffTotalEditedAt: at } : {}) };
}

export async function loadBookingInvoice(
  kind: InvoiceKind,
  bookingId: string,
  approval = false,
): Promise<BookingInvoice | null> {
  const supabase = createServiceRoleClient();
  const { data, error } = await supabase
    .from("booking_invoices")
    .select("payload,updated_at")
    .eq("booking_kind", kind)
    .eq("booking_id", bookingId)
    .maybeSingle();
  if (error && (approval || error.code !== "42P01")) throw new Error(error.message);
  if (kind === "standalone") {
    if (!data?.payload) return null;
    const fallback = data.payload as BookingInvoice;
    return normalizeInvoice(data.payload, fallback);
  }
  const generated = kind === "rental"
    ? await buildRentalInvoice(bookingId, approval)
    : await buildFacilityInvoice(bookingId);
  if (!generated) return null;
  let invoice = normalizeInvoice(data?.payload, generated);
  const editedAt = "staffTotalEditedAt" in generated ? generated.staffTotalEditedAt : undefined;
  if (kind === "facility" && typeof editedAt === "string" && (!data?.updated_at || Date.parse(editedAt) > Date.parse(data.updated_at))) {
    invoice = applyFacilityInvoiceTotal(invoice, calculateInvoiceTotals(generated).total, generated.tax);
  }
  if (kind === "rental") {
    // Reservation dates always follow the booking; retain custom invoice prose.
    const reserved = generated.eventDetails.split("\n")[0];
    invoice.eventDate = generated.eventDate;
    invoice.eventDetails = [reserved, ...invoice.eventDetails.split("\n").filter(line => !line.startsWith("Reserved:"))].join("\n");
  }
  const result = { ...invoice, paymentsReceived: generated.paymentsReceived };
  if (approval) {
    // Never trust a cached invoice for this decision or serialize the authorization.
    Object.defineProperty(result, "rentalPaymentClear", {
      value: kind === "rental" && "rentalPaymentClear" in generated && generated.rentalPaymentClear === true,
      enumerable: false,
    });
  }
  return result;
}

export type StandaloneInvoiceSummary = {
  bookingId: string;
  invoiceNumber: string;
  customerName: string;
  customerEmail: string;
  balanceDue: number;
  updatedAt: string;
};

export async function listStandaloneInvoices(): Promise<StandaloneInvoiceSummary[]> {
  const supabase = createServiceRoleClient();
  const { data, error } = await supabase
    .from("booking_invoices")
    .select("booking_id,invoice_number,customer_email,balance_due,updated_at,payload")
    .eq("booking_kind", "standalone")
    .order("updated_at", { ascending: false })
    .limit(100);
  if (error?.code === "42P01") return [];
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => {
    const payload = row.payload as Partial<BookingInvoice> | null;
    return {
      bookingId: String(row.booking_id),
      invoiceNumber: String(row.invoice_number),
      customerName: clean(payload?.customerName) || "Unnamed customer",
      customerEmail: clean(row.customer_email),
      balanceDue: money(row.balance_due),
      updatedAt: String(row.updated_at),
    };
  });
}

export async function saveBookingInvoice(invoice: BookingInvoice): Promise<void> {
  const normalized = normalizeInvoice(invoice, invoice);
  if (normalized.kind !== "standalone") {
    normalized.paymentsReceived = sumBookingPaymentCents((await loadBookingPaymentMap(normalized.kind, [normalized.bookingId])).get(normalized.bookingId) ?? []) / 100;
  }
  const totals = calculateInvoiceTotals(normalized);
  const supabase = createServiceRoleClient();
  const { error } = await supabase.from("booking_invoices").upsert(
    {
      booking_kind: normalized.kind,
      booking_id: normalized.bookingId,
      invoice_number: normalized.invoiceNumber,
      customer_email: normalized.customerEmail || null,
      payload: normalized,
      subtotal: totals.subtotal,
      total: totals.total,
      balance_due: totals.balanceDue,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "booking_kind,booking_id" },
  );
  if (error) throw new Error(error.message);
}

export async function markInvoiceEmailed(
  kind: InvoiceKind,
  bookingId: string,
): Promise<void> {
  const supabase = createServiceRoleClient();
  await supabase
    .from("booking_invoices")
    .update({ last_emailed_at: new Date().toISOString() })
    .eq("booking_kind", kind)
    .eq("booking_id", bookingId);
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;",
  })[character] ?? character);
}

export function invoiceEmailHtml(invoice: BookingInvoice): string {
  const totals = calculateInvoiceTotals(invoice);
  const currency = (value: number) => new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(value);
  const rows = invoice.lineItems.map((item) => `
    <tr><td style="padding:10px;border-bottom:1px solid #d9e1ea">${escapeHtml(item.description)}</td><td style="padding:10px;text-align:center;border-bottom:1px solid #d9e1ea">${item.quantity}</td><td style="padding:10px;text-align:right;border-bottom:1px solid #d9e1ea">${currency(item.unitPrice)}</td><td style="padding:10px;text-align:right;border-bottom:1px solid #d9e1ea">${currency(item.quantity * item.unitPrice)}</td></tr>`).join("");
  return `<div style="font-family:Arial,sans-serif;color:#182334;max-width:760px;margin:auto">
    <div style="border-top:8px solid #173b65;border-bottom:3px solid #d93645;padding:18px 0;display:flex;justify-content:space-between">
      <div><img src="https://jumpingjaxllc.com/logo.png" alt="Jumping Jax" style="max-width:220px;max-height:85px"><div style="font-size:13px;color:#627086">559 Beaudrot Road, Greenwood, SC<br>864-933-1420 · info@jumpingjaxllc.com</div></div>
      <div style="font-size:26px;font-weight:bold;color:#d93645">INVOICE</div>
    </div>
    <p><strong>Invoice:</strong> ${escapeHtml(invoice.invoiceNumber)}<br><strong>Invoice date:</strong> ${escapeHtml(invoice.invoiceDate)}<br><strong>Due date:</strong> ${escapeHtml(invoice.dueDate)}</p>
    <div style="display:flex;gap:30px"><p style="flex:1"><strong>Bill to</strong><br>${escapeHtml(invoice.customerName)}<br>${escapeHtml(invoice.customerEmail)}<br>${escapeHtml(invoice.customerPhone)}<br>${escapeHtml(invoice.billingAddress).replace(/\n/g,"<br>")}</p><p style="flex:1"><strong>Event</strong><br>${escapeHtml(invoice.eventDate)}<br>${escapeHtml(invoice.eventAddress).replace(/\n/g,"<br>")}<br>${escapeHtml(invoice.eventDetails).replace(/\n/g,"<br>")}</p></div>
    <table style="width:100%;border-collapse:collapse"><thead><tr style="background:#173b65;color:white"><th style="padding:10px;text-align:left">Description</th><th>Qty</th><th style="text-align:right">Unit price</th><th style="padding:10px;text-align:right">Amount</th></tr></thead><tbody>${rows}</tbody></table>
    <div style="margin-left:auto;width:320px;margin-top:16px"><p>Subtotal: <strong>${currency(totals.subtotal)}</strong></p><p>Delivery fee: <strong>${currency(invoice.deliveryFee)}</strong></p><p>Discount: <strong>-${currency(invoice.discount)}</strong></p><p>Tax: <strong>${currency(invoice.tax)}</strong></p><p>Payments received: <strong>-${currency(invoice.paymentsReceived)}</strong></p><p style="background:#173b65;color:white;padding:12px;font-size:18px">Balance due: <strong>${currency(totals.balanceDue)}</strong></p></div>
    <div style="border-left:4px solid #d93645;padding:10px 14px"><strong>Remit payment to</strong><br>Jumping Jax LLC<br>86 Brock Road<br>Honea Path, SC 29654<br><br><strong>Payment due by the due date shown above. Make checks payable to Jumping Jax LLC and include the invoice number.</strong></div>
    <p style="background:#eef4fa;color:#d93645;text-align:center;font-size:20px;font-weight:bold;padding:14px">Thank you for your business!</p>
  </div>`;
}
