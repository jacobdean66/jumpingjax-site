import { syncApprovedRentalCalendar } from "@/lib/bookings/rentals-calendar-sync";
import { revalidatePath } from "next/cache";
import { after, NextResponse } from "next/server";

import {
  buildRentalEditUpdate,
  isValidBookingId,
  parseRentalEditInput,
  rentalBookingIsEditable,
} from "@/lib/admin/booking-edit";
import { verifyAdminAccess } from "@/lib/admin/session";
import { rentalReservedDates } from "@/lib/rentals/rental-period";
import { rateLimit } from "@/lib/rate-limit";
import { createServiceRoleClient } from "@/lib/supabase/admin";
import { runRoutePlannerAgent } from "@/lib/admin/route-planner-agent";

const RENTAL_EDIT_SELECT =
  "id, google_calendar_generation, status, customer_name, customer_email, customer_phone, rental_item, rental_name, event_date, duration, foam_duration, span_days, rental_day_charges, event_address, delivery_time, event_start_time, requested_delivery_window, distance_miles, delivery_fee, mileage_fee, setup_location, setup_surface, setup_access, setup_notes, payment_method, subtotal, total, google_calendar_event_id, google_calendar_secondary_event_id, google_foam_calendar_event_id";

type RentalEditRow = {
  id: number | string;
  status: string;
  customer_name: string | null;
  customer_email: string | null;
  customer_phone: string | null;
  rental_item: string;
  rental_name: string | null;
  event_date: string;
  duration: string | null;
  foam_duration: string | null;
  span_days: number | null;
  event_address: string | null;
  delivery_time: string | null;
  event_start_time: string | null;
  requested_delivery_window: string | null;
  distance_miles: number | null;
  delivery_fee: number | null;
  mileage_fee: number | null;
  setup_location: string | null;
  setup_surface: string | null;
  setup_access: string | null;
  setup_notes: string | null;
  payment_method: string | null;
  subtotal: number | null;
  total: number | null;
  google_calendar_generation: number;
  google_calendar_event_id: string | null;
  google_calendar_secondary_event_id: string | null;
  google_foam_calendar_event_id: string | null;
};

type RentalItemRow = {
  quantity?: number;
  unit_price?: number | null;
  booking_id: number | string;
  rental_item: string;
  rental_name: string | null;
};

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const limited = rateLimit(req, {
    scope: "admin-rental-edit",
    limit: 60,
    windowMs: 60 * 60 * 1000,
  });
  if (limited) return limited;

  const auth = await verifyAdminAccess();
  if (!auth.ok) {
    return NextResponse.json(
      { ok: false, message: "Admin authentication required." },
      { status: auth.reason === "missing_config" ? 503 : 401 },
    );
  }

  const { id } = await context.params;
  if (!isValidBookingId(id)) {
    return NextResponse.json(
      { ok: false, message: "Invalid rental ID." },
      { status: 400 },
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { ok: false, message: "Invalid JSON body." },
      { status: 400 },
    );
  }

  const parsed = parseRentalEditInput(body);
  if (!parsed.ok) {
    return NextResponse.json(
      { ok: false, message: parsed.error },
      { status: 400 },
    );
  }

  const supabase = createServiceRoleClient();
  const { data: existing, error: loadError } = await supabase
    .from("bookings")
    .select(RENTAL_EDIT_SELECT)
    .eq("id", id)
    .maybeSingle<RentalEditRow>();

  if (loadError) {
    console.error("[api/admin/rentals/edit] load failed", loadError.code);
    return NextResponse.json(
      { ok: false, message: "Could not load this rental." },
      { status: 503 },
    );
  }

  if (!existing) {
    return NextResponse.json(
      { ok: false, message: "Rental not found." },
      { status: 404 },
    );
  }

  if (!rentalBookingIsEditable(existing.status)) {
    return NextResponse.json(
      {
        ok: false,
        message:
          "Only pending or approved rentals can be edited. Restore a cancelled rental first if needed.",
      },
      { status: 409 },
    );
  }

  const { data: itemRows, error: itemError } = await supabase
    .from("booking_rental_items")
    .select("booking_id, rental_item, rental_name, quantity, unit_price")
    .eq("booking_id", id);

  if (itemError) {
    console.error("[api/admin/rentals/edit] items load failed", itemError.code);
    return NextResponse.json(
      { ok: false, message: "Could not load rental items." },
      { status: 503 },
    );
  }

  const loadedItems: RentalItemRow[] =
    ((itemRows ?? []) as RentalItemRow[]).length > 0
      ? ((itemRows ?? []) as RentalItemRow[])
      : [
          {
            booking_id: existing.id,
            rental_item: existing.rental_item,
            rental_name: existing.rental_name,
          },
        ];

  const items = loadedItems.some(item => item.rental_item === existing.rental_item) ? loadedItems :
    [...loadedItems, { booking_id: existing.id, rental_item: existing.rental_item, rental_name: existing.rental_name }];
  const currentEventDate = String(existing.event_date).slice(0, 10);
  const { data, error: updateError } = await supabase.rpc("edit_rental_booking_atomic", {
    p_id: id,
    p_update: buildRentalEditUpdate(parsed.value),
    p_period: parsed.value.spanDays === undefined ? null : {
      spanDays: parsed.value.spanDays, dayCharges: parsed.value.dayCharges,
    },
    p_expected: parsed.value.expectedPeriod ?? null,
  });
  if (updateError) {
    const conflict = updateError.message.includes("booking_conflict");
    const stale = updateError.message.includes("rental_edit_stale");
    const retry = ["40001", "40P01"].includes(updateError.code);
    return NextResponse.json({ ok: false, message: conflict
      ? (updateError.details || "An item is already reserved during this period.")
      : stale ? "This rental's dates or pricing changed. Refresh and reopen it before saving."
      : retry ? "Another reservation changed at the same time. Refresh and try again."
      : updateError.message.includes("rental_price_needs_review") ? "This booking's stored price needs review before changing its rental period."
      : "The rental could not be updated. No changes were saved." },
      { status: conflict || stale || retry || updateError.message.includes("rental_not_editable") ? 409 : 503 });
  }
  const updated = data as RentalEditRow | null;

  if (!updated) {
    return NextResponse.json(
      {
        ok: false,
        message: "Rental was not updated. It may have changed status.",
      },
      { status: 409 },
    );
  }

  let calendarSyncFailed = false;
  if (updated.status === "approved") {
    calendarSyncFailed = !(await syncApprovedRentalCalendar({
      supabase,
      booking: updated,
      items,
    }));
  }

  after(() =>
    runRoutePlannerAgent({
      bookingId: id,
      eventDates: [...new Set([...rentalReservedDates(currentEventDate, existing.span_days ?? 1), ...rentalReservedDates(updated.event_date, updated.span_days ?? 1)])],
      trigger: "rental.edited",
    }),
  );

  revalidatePath("/admin");
  revalidatePath("/admin/rentals");
  revalidatePath("/admin/schedule");
  revalidatePath("/admin/deliveries");

  return NextResponse.json({
    ok: true,
    message: calendarSyncFailed
      ? "Rental updated. Calendar sync needs attention — use Retry calendar sync from Confirm if needed."
      : "Rental updated.",
    calendarSyncFailed,
  });
}
