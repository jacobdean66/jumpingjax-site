export const runtime = "nodejs";
// trigger redeploy
export const dynamic = "force-dynamic";

import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";

import {
  defaultAvailabilityWindow,
  unavailableYmdsFromBookings,
  type BookingSpanRow,
} from "@/lib/bookings/unavailableDates";
import { RENTAL_INVENTORY_BLOCKING_STATUSES } from "@/lib/bookings/rental-lifecycle";
import { isSupabaseServiceConfigured } from "@/lib/supabase/admin";
import { getWebsiteRentalBySlug, loadWebsiteRentals } from "@/lib/rentals/public-catalog";
import { toYMD } from "@/lib/mockBooking";
import { parseBatchRentalRequest, readBatchRentalHolds } from "@/lib/bookings/unavailable-batch";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  if (searchParams.has("rental_items")) {
    try {
      const request = parseBatchRentalRequest(searchParams);
      if (!isSupabaseServiceConfigured()) throw Error("Calendar database is unavailable");
      const { winStart, winEnd } = defaultAvailabilityWindow(6);
      const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
      const result = await readBatchRentalHolds({ ...request, window: { start: toYMD(winStart), end: toYMD(winEnd) } }, {
        loadApprovedSlugs: async () => (await loadWebsiteRentals()).map(rental => rental.slug),
        loadRows: async ({ from, to, statuses, limit }) => {
          const { data, error, count } = await supabase.from("bookings")
            .select("event_date,span_days,status,rental_item,booking_rental_items(rental_item)", { count: "exact" })
            .in("status", [...statuses]).gte("event_date", from).lte("event_date", to)
            .order("id", { ascending: true }).limit(limit);
          if (error) throw Error("Calendar booking read is unavailable");
          return { rows: data ?? [], count };
        },
      });
      return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
    } catch (error) {
      const invalid = error instanceof Error && /^(A bounded rental_items|Invalid batch rental date|A valid public rental)/.test(error.message);
      return NextResponse.json({ error: invalid ? "invalid_batch_calendar_request" : "availability_unavailable" },
        { status: invalid ? 400 : 503, headers: { "Cache-Control": "no-store" } });
    }
  }
  const rental_item = searchParams.get("rental_item")?.trim();
  const rental = rental_item
    ? await getWebsiteRentalBySlug(rental_item)
    : undefined;
  if (!rental_item || !rental) {
    return NextResponse.json(
      { error: "A valid rental_item is required" },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const monthsAheadRaw = searchParams.get("months_ahead") ?? searchParams.get("monthsAhead");
  const monthsAhead =
    monthsAheadRaw !== null && /^\d+$/.test(monthsAheadRaw)
      ? Math.min(36, Math.max(1, Number(monthsAheadRaw)))
      : 6;

  if (!isSupabaseServiceConfigured()) {
    return NextResponse.json(
      { error: "availability_unavailable", ymds: [] },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
    );
    const { winStart, winEnd } = defaultAvailabilityWindow(monthsAhead);

    const { data: primaryRows, error } = await supabase
      .from("bookings")
      .select("event_date, span_days")
      .eq("rental_item", rental_item)
      .in("status", RENTAL_INVENTORY_BLOCKING_STATUSES);

    if (error) {
      console.error("[availability] primary booking read failed", { code: error.code });
      return NextResponse.json(
        { error: "availability_unavailable", ymds: [] },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      );
    }

    const { data: childItems, error: childError } = await supabase
      .from("booking_rental_items")
      .select("booking_id")
      .eq("rental_item", rental_item);
    if (childError) {
      console.error("[availability] cart item read failed", { code: childError.code });
      return NextResponse.json(
        { error: "availability_unavailable", ymds: [] },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      );
    }

    const childIds = [...new Set((childItems ?? []).map((row) => row.booking_id))];
    let secondaryRows: BookingSpanRow[] = [];
    if (childIds.length > 0) {
      const { data, error: secondaryError } = await supabase
        .from("bookings")
        .select("event_date, span_days")
        .in("id", childIds)
        .in("status", RENTAL_INVENTORY_BLOCKING_STATUSES);
      if (secondaryError) {
        console.error("[availability] cart booking read failed", { code: secondaryError.code });
        return NextResponse.json(
          { error: "availability_unavailable", ymds: [] },
          { status: 503, headers: { "Cache-Control": "no-store" } },
        );
      }
      secondaryRows = (data ?? []) as BookingSpanRow[];
    }

    const rows = [...((primaryRows ?? []) as BookingSpanRow[]), ...secondaryRows];
    const ymds = unavailableYmdsFromBookings(rows, winStart, winEnd);
    return NextResponse.json(
      { ymds, error: null },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    console.error("[api/unavailable-dates] load unavailable", e);
    return NextResponse.json(
      { error: "availability_unavailable", ymds: [] },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
