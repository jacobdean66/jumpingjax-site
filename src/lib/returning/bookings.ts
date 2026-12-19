import { createServiceRoleClient } from "@/lib/supabase/admin";
import { loadPublicFacilityAvailabilityRows } from "@/lib/facility-parties/availability-query";
import {
  planFacilityReschedule,
  wallClockFromFacilityTimes,
} from "@/lib/facility-parties/schedule-mutation";
import { loadBookingInvoice } from "@/lib/invoices/store";
import { calculateInvoiceTotals } from "@/lib/invoices/shared";
import { loadBookingPaymentMap } from "@/lib/payments/store";
import { rentalCardInstructions } from "@/lib/payments/rental-approval";
import {
  SWIPESIMPLE_FACILITY_DEPOSIT_URL,
  SWIPESIMPLE_RENTAL_PAYMENT_URL,
} from "@/lib/payments/swipesimple";
import {
  rentalCalendarIds,
  processRentalCalendarRemovals,
} from "@/lib/bookings/rental-calendar-removal";
import { syncApprovedRentalCalendar } from "@/lib/bookings/rentals-calendar-sync";
import { syncConfirmedFacilityCalendar } from "@/lib/bookings/facility-calendar-sync";
import { deleteGoogleCalendarDestinations } from "@/lib/google/calendar";
import { recordWorkflowOutcome } from "@/lib/bookings/workflow-state";
import { type Session, reviewKey } from "./session";
import { randomUUID } from "node:crypto";
import { z } from "zod";

const keys = z.object({
  kind: z.enum(["facility", "rental"]),
  id: z.string().regex(/^(?:[1-9]\d{0,17}|[a-f0-9-]{36})$/),
});
const request = keys.extend({
  change: z.enum(["move", "cancel"]),
  date: z.string().date().nullable(),
  time: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
    .nullable(),
});
export const delivery = keys.extend({
  action: z.literal("delivery"),
  kind: z.literal("rental"),
  revision: z.string().regex(/^[a-f0-9]{64}$/),
  address: z.union([z.literal(""), z.string().trim().min(8).max(250).regex(/^[^\r\n]+$/)]),
  time: z.union([z.literal(""), z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)]),
  note: z.string().trim().max(500),
  approved: z.literal(true),
}).strict();

export async function saveDelivery(db: DB, session: Session, d: z.infer<typeof delivery>) {
  if (session.expires <= Date.now()) throw new Review();
  const result = await db.rpc("save_delivery_preferences", {
    p_id: d.id, p_email: session.email, p_revision: d.revision,
    p_address: d.address, p_time: d.time, p_note: d.note,
  });
  if (result.error) throw Error("delivery");
  if (result.data !== true) throw new Review();
  return details(db, session.email, d);
}

export const selection = keys.extend({ action: z.literal("details") }).strict();
export const preview = request.extend({ action: z.literal("review") }).strict();
export const commit = request
  .extend({
    action: z.literal("apply"),
    operation: z.string().uuid(),
    revision: z.string().length(64),
    approval: z.string().length(64),
    approved: z.literal(true),
  })
  .strict();
type Key = z.infer<typeof keys>;
type Change = z.infer<typeof request>;
type Apply = z.infer<typeof commit>;
type DB = ReturnType<typeof createServiceRoleClient>;
export class Review extends Error {}
const today = () =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "America/New_York" }).format(
    new Date(),
  );
const table = (k: Key) =>
  k.kind === "facility" ? "facility_bookings" : "bookings";
const match = (email: string) => email.replace(/[\\%_]/g, "\\$&");
export async function list(db: DB, email: string) {
  const [r, f] = await Promise.all([
    db
      .from("bookings")
      .select("id,event_date,status,rental_name,customer_email")
      .ilike("customer_email", match(email))
      .in("status", ["pending", "approved", "cancelled", "canceled"])
      .order("event_date", { ascending: false })
      .limit(100),
    db
      .from("facility_bookings")
      .select("id,readable_date,party_label,email,status")
      .ilike("email", match(email))
      .in("status", ["pending", "confirmed", "cancelled", "canceled"])
      .order("start_time", { ascending: false })
      .limit(100),
  ]);
  if (r.error || f.error) throw Error("lookup");
  return [
    ...r.data
      .filter((b) => b.customer_email?.toLowerCase() === email)
      .map((b) => ({
        kind: "rental",
        id: String(b.id),
        date: b.event_date,
        label: b.rental_name || "Rental",
      })),
    ...f.data
      .filter((b) => b.email?.toLowerCase() === email)
      .map((b) => ({
        kind: "facility",
        id: String(b.id),
        date: b.readable_date,
        label: b.party_label || "Facility party",
      })),
  ].sort((a, b) => String(b.date).localeCompare(String(a.date)));
}
export async function revision(db: DB, email: string, k: Key) {
  const { data, error } = await db.rpc("booking_return_revision", {
    p_kind: k.kind,
    p_id: k.id,
    p_email: email,
  });
  if (error || typeof data !== "string" || data.length !== 64)
    throw new Review();
  return data;
}
export async function read(db: DB, email: string, k: Key) {
  const { data: b, error } = await db
    .from(table(k))
    .select("*")
    .eq("id", k.id)
    .maybeSingle();
  const facility = k.kind === "facility";
  if (
    error ||
    !b ||
    String(b.id) !== k.id ||
    String(facility ? b.email : b.customer_email)
      .trim()
      .toLowerCase() !== email ||
    ![
      "pending",
      facility ? "confirmed" : "approved",
      "cancelled",
      "canceled",
    ].includes(b.status)
  )
    throw new Review();
  const clock = facility
    ? wallClockFromFacilityTimes(b.start_time, b.end_time)
    : null;
  if (facility && !clock) throw new Review();
  const date = clock?.date ?? b.event_date;
  return { b, date, clock };
}
async function payments(db: DB, k: Key) {
  const entries = (await loadBookingPaymentMap(k.kind, [k.id])).get(k.id) ?? [];
  const valid = entries.every(
    (e) =>
      e.bookingKind === k.kind &&
      e.bookingId === k.id &&
      ["posted", "voided"].includes(e.status) &&
      Number.isSafeInteger(e.amountCents),
  );
  const posted = entries.filter((e) => e.status === "posted");
  const paid = posted.reduce((a, b) => a + b.amountCents, 0);
  const deposit =
    valid &&
    paid >= 5000 &&
    posted.some(
      (e) => e.paymentPurpose === "deposit" && e.amountCents === 5000,
    );
  const receipt = await db
    .from("booking_return_receipts")
    .select("credit_cents,credit_until")
    .eq("booking_kind", k.kind)
    .eq("booking_id", k.id)
    .eq("action", "cancel")
    .order("created_at", { ascending: false })
    .limit(1);
  if (receipt.error) throw Error("receipt");
  return {
    valid,
    paid,
    deposit,
    empty: valid && !posted.length,
    credit: receipt.data[0]?.credit_cents ? receipt.data[0].credit_until : null,
  };
}
export async function details(db: DB, email: string, k: Key) {
  const version = await revision(db, email, k);
  const { b, date, clock } = await read(db, email, k);
  const [p, i] = await Promise.all([
    payments(db, k),
    // Require the guarded store's fresh payment decision for rental links.
    loadBookingInvoice(k.kind, k.id, k.kind === "rental"),
  ]);
  const closed = ["cancelled", "canceled"].includes(b.status);
  const invoice =
    i &&
    i.kind === k.kind &&
    String(i.bookingId) === k.id &&
    p.valid &&
    Math.round(i.paymentsReceived * 100) === p.paid
      ? {
          number: i.invoiceNumber,
          lines: i.lineItems.map(({ description, quantity, unitPrice }) => ({
            description,
            quantity,
            unitPrice,
          })),
          ...calculateInvoiceTotals(i),
          paid: i.paymentsReceived,
          tax: i.tax,
          discount: i.discount,
          delivery: i.deliveryFee,
        }
      : null;
  let url: string | null = null,
    info = "";
  if (
    !closed &&
    date >= today() &&
    p.empty &&
    invoice &&
    !b.payment_confirmed_at
  ) {
    if (
      k.kind === "facility" &&
      b.status === "pending" &&
      !b.deposit_paid_override &&
      Date.parse(b.start_time) > Date.now() &&
      invoice.balanceDue >= 50
    ) {
      url = SWIPESIMPLE_FACILITY_DEPOSIT_URL;
      info =
        "Use the $50 party deposit link only if you have not already paid.";
    }
    if (k.kind === "rental" && b.status === "approved") {
      const message = await rentalCardInstructions(
        "confirm",
        b.payment_method,
        k.id,
        Number(b.total),
        async () => i,
      );
      if (message) {
        url = SWIPESIMPLE_RENTAL_PAYMENT_URL;
        info = message.replace(url, "").trim();
      }
    }
  }
  if (version !== (await revision(db, email, k))) throw new Review();
  const status = closed
    ? "cancelled"
    : k.kind === "facility"
      ? p.deposit && b.status === "confirmed"
        ? "confirmed"
        : p.deposit
          ? "deposit recorded, status pending"
          : "deposit unverified"
      : b.status;
  return {
    kind: k.kind,
    id: k.id,
    date,
    delivery: k.kind === "rental" && !closed && date > today() ? {
      revision: version,
      currentAddress: String(b.event_address ?? ""),
      window: String(b.requested_delivery_window || b.delivery_time || ""),
      address: String(b.requested_new_address ?? ""),
      time: String(b.requested_new_time ?? ""),
      note: String(b.customer_arrival_note ?? ""),
    } : null,
    time: clock ? b.readable_time : b.event_start_time,
    status,
    invoice,
    url,
    info,
    credit: closed ? p.credit : null,
    canChange:
      !closed &&
      (clock ? Date.parse(b.start_time) > Date.now() : date > today()),
  };
}
export async function lines(db: DB, id: string, primary: string, name: string) {
  const r = await db
    .from("booking_rental_items")
    .select(
      "rental_item,rental_name,quantity,unit_price,delivery_route_status,delivery_truck,delivery_date,planned_arrival_time",
    )
    .eq("booking_id", id);
  if (r.error) throw new Review();
  const items = r.data;
  if (!items.some((i) => i.rental_item === primary))
    items.push({
      rental_item: primary,
      rental_name: name,
      quantity: 1,
      unit_price: null,
      delivery_truck: null,
      delivery_date: null,
      planned_arrival_time: null,
      delivery_route_status: null,
    });
  return items;
}
async function plan(db: DB, email: string, k: Change) {
  const version = await revision(db, email, k);
  const { b, date, clock } = await read(db, email, k);
  const p = await payments(db, k);
  if (
    !p.valid ||
    !["pending", "approved", "confirmed"].includes(b.status) ||
    (clock ? Date.parse(b.start_time) <= Date.now() : date <= today())
  )
    throw new Review();
  const cancel = k.change === "cancel";
  if (
    cancel
      ? k.date || k.time
      : !k.date || k.date <= today() || (k.date === date && !clock) || k.date > "2027-12-31"
  )
    throw new Review();
  let slot = null;
  if (clock) {
    if (
      cancel &&
      ((!p.empty && (!p.deposit || p.paid !== 5000)) ||
        (!p.deposit && b.status === "confirmed"))
    )
      throw new Review();
    if (!cancel && k.date) {
      const rows = await loadPublicFacilityAvailabilityRows(db, k.date);
      if (!rows.ok) throw new Review();
      const time = k.time?.split(":").map(Number);
      const v = planFacilityReschedule({
        current: {
          ...clock,
          id: k.id,
          kind: b.party_kind,
          roomId: b.room,
          status: b.status,
        },
        requestedDate: k.date,
        requestedStartMinutes: time
          ? time[0] * 60 + time[1]
          : clock.startMinutes,
        rows: rows.rows,
      });
      if (!v.ok || !v.slotChanged) throw new Review();
      slot = { start: v.startTimeIso, end: v.endTimeIso, time: v.readableTime };
    }
  } else {
    const items = await lines(db, k.id, b.rental_item, b.rental_name);
    if (
      k.time ||
      [b, ...items].some(
        (i) =>
          i.delivery_truck ||
          i.planned_arrival_time ||
          i.delivery_date ||
          (i.delivery_route_status && i.delivery_route_status !== "unplanned"),
      ) ||
      (cancel && (!p.empty || b.payment_confirmed_at))
    )
      throw new Review();
    if (!cancel && k.date) {
      const span = Number(b.span_days ?? 1);
      if (!Number.isInteger(span) || span < 1 || span > 3) throw new Review();
      const end = new Date(Date.parse(k.date) + (span - 1) * 86400000)
        .toISOString()
        .slice(0, 10);
      await Promise.all(
        items.map(async (i) => {
          const { data, error } = await db.rpc("rental_stock_window", {
            p_slug: i.rental_item,
            p_start: k.date,
            p_end: end,
            p_exclude: k.id,
          });
          if (
            error ||
            !Number.isInteger(data?.remaining) ||
            data.remaining < (i.quantity ?? 1)
          )
            throw new Review();
        }),
      );
    }
  }
  if (version !== (await revision(db, email, k))) throw new Review();
  return {
    version,
    slot,
    from: date,
    note: cancel
      ? p.deposit
        ? "Your $50 deposit becomes a facility party credit for 12 months. No cash refund."
        : "No cancellation fee."
      : "Same booking, same duration. Recorded payments stay on the booking.",
  };
}
export async function review(db: DB, session: Session, k: Change) {
  const planned = await plan(db, session.email, k);
  const operation = randomUUID();
  const approved = {
    ...request.parse(k),
    operation,
    revision: planned.version,
  };
  return {
    ...approved,
    from: planned.from,
    note: planned.note,
    when: planned.slot?.time,
    approval: reviewKey(session, approved),
  };
}
async function project(db: DB, k: Apply, email: string) {
  const { b, date } = await read(db, email, k);
  const cancel = k.change === "cancel";
  if (
    cancel
      ? b.status !== "cancelled"
      : date !== k.date ||
        !["approved", "confirmed", "pending"].includes(b.status)
  )
    return false;
  if (k.kind === "facility") {
    if (cancel) {
      const deleted = await deleteGoogleCalendarDestinations({
        primaryCalendarId:
          process.env.GOOGLE_FACILITY_CALENDAR_ID?.trim() || "primary",
        primaryEventId: b.google_calendar_event_id,
        secondaryEventId: b.google_calendar_secondary_event_id,
      });
      return (
        deleted.primaryStatus !== "failed" &&
        deleted.secondaryStatus !== "failed"
      );
    }
    return (
      b.status !== "confirmed" ||
      syncConfirmedFacilityCalendar({ booking: b, supabase: db })
    );
  }
  if (cancel) {
    await processRentalCalendarRemovals(db, k.id);
    return true;
  }
  return (
    b.status !== "approved" ||
    syncApprovedRentalCalendar({
      booking: b,
      supabase: db,
      items: await lines(db, k.id, b.rental_item, b.rental_name),
    })
  );
}
export async function apply(db: DB, session: Session, k: Apply) {
  const data = {
    ...request.parse(k),
    operation: k.operation,
    revision: k.revision,
  };
  if (k.approval !== reviewKey(session, data)) throw new Review();
  const history = async () => {
    const result = await db
      .from("booking_return_receipts")
      .select("operation,booking_kind,booking_id,action,target,credit_until")
      .eq("operation", k.operation)
      .maybeSingle();
    if (result.error) throw Error("history");
    const r = result.data;
    if (
      r &&
      (r.booking_id !== k.id ||
        r.booking_kind !== k.kind ||
        r.action !== k.change ||
        r.target !== (k.date ?? "cancel"))
    )
      throw new Review();
    return r;
  };
  const previous = await history();
  // A receipt confirms the booking transaction only. Replaying a calendar
  // write after a lost response could duplicate an external side effect.
  let canProject = false;
  if (!previous) {
    const check = await plan(db, session.email, k);
    if (check.version !== k.revision || session.expires <= Date.now())
      throw new Review();
    const result = await db.rpc("booking_return_apply", {
      p_operation: k.operation,
      p_kind: k.kind,
      p_id: k.id,
      p_email: session.email,
      p_version: k.revision,
      p_action: k.change,
      p_target: k.date,
      p_slot: check.slot ?? {},
      p_calendars:
        k.kind === "rental" && k.change === "cancel" ? rentalCalendarIds() : {},
    });
    if (result.error && result.error.code === "P0001") throw new Review();
    const proof = result.data;
    canProject =
      !result.error &&
      proof?.projection_owner === true &&
      proof.operation === k.operation &&
      proof.booking_kind === k.kind &&
      proof.booking_id === k.id &&
      proof.action === k.change &&
      proof.target === (k.date ?? "cancel");
  }
  const receipt = previous ?? (await history());
  if (!receipt) throw Error("no receipt");
  const { b, date } = await read(db, session.email, k);
  if (
    k.change === "cancel"
      ? b.status !== "cancelled"
      : date !== k.date ||
        !["approved", "confirmed", "pending"].includes(b.status)
  )
    throw Error("readback");
  let attention = !canProject;
  if (canProject) {
    try {
      attention = !(await project(db, k, session.email));
    } catch {
      attention = true;
    }
    if (attention)
      await recordWorkflowOutcome({
        supabase: db,
        kind: k.kind,
        bookingId: k.id,
        step: "calendar",
        outcome: "failed",
        safeErrorClass: "calendar_projection_failed",
      });
  }
  return {
    changed: true,
    action: k.change,
    date,
    credit: receipt.credit_until,
    attention,
  };
}
