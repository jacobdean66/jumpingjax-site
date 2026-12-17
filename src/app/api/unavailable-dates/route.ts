import { isFoamPartyRentalItem } from "@/lib/rentals/rental-pricing-text";
export const runtime = "nodejs";
// trigger redeploy
export const dynamic = "force-dynamic";

import { readFoamSlots } from "@/lib/rentals/foam-schedule";
import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";

import {
  defaultAvailabilityWindow,
} from "@/lib/bookings/unavailableDates";
import { isSupabaseServiceConfigured } from "@/lib/supabase/admin";
import { getWebsiteRentalBySlug, loadWebsiteRentals } from "@/lib/rentals/public-catalog";
import { toYMD } from "@/lib/mockBooking";
import { parseBatchRentalRequest, readBatchRentalHolds } from "@/lib/bookings/unavailable-batch";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  if (searchParams.has("foam_minutes")) {
    const date = searchParams.get("date") ?? "";
    const units = Number(searchParams.get("units") ?? 1);
    const minutes = Number(searchParams.get("foam_minutes"));
    const { winStart, winEnd } = defaultAvailabilityWindow(6);
    const headers = { "Cache-Control": "no-store" };
    const stamp = Date.parse(date);
    if (![1,2].includes(units) || ![30,60,120].includes(minutes) || !Number.isFinite(stamp) ||
        new Date(stamp).toISOString().slice(0,10) !== date || date < toYMD(winStart) || date > toYMD(winEnd))
      return NextResponse.json({error:"Invalid foam date or duration"}, {status:400,headers});
    try {
      if (!isSupabaseServiceConfigured()) throw Error();
      const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
      const {data,error} = await supabase.rpc("foam_slots", {p_day:date,p_minutes:minutes}).order("slot");
      if (error) throw error;
      return NextResponse.json({date,minutes,slots:readFoamSlots(data).map(({time,remaining}) => ({time,available:remaining >= units})),observedAt:new Date().toISOString(),bookingConfirmed:false}, {headers});
    } catch {
      return NextResponse.json({error:"Foam calendar unavailable"}, {status:503,headers});
    }
  }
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
      const {data:counts,error} = await supabase.rpc("rental_stock_for_date", {p_slugs:request.slugs,p_day:request.date});
      if (error || !counts) throw Error("Stock unavailable");
      const items = result.items.map(item => {
        const remaining = counts[item.slug];
        if (!Number.isSafeInteger(remaining) || remaining < 0) throw Error("Stock incomplete");
        return {...item,held:remaining===0,remaining:isFoamPartyRentalItem(item.slug) ? Math.min(1,remaining) : remaining};
      });
      return NextResponse.json({...result,items}, { headers: { "Cache-Control": "no-store" } });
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

    const { data: stock, error } = await supabase.rpc("rental_stock_window", {
      p_slug:rental_item,p_start:toYMD(winStart),p_end:toYMD(winEnd)
    });
    if (error || !Number.isSafeInteger(stock?.capacity) || !stock?.days) throw Error("Stock unavailable");
    if (isFoamPartyRentalItem(rental_item)) {
      stock.capacity = 1;
      for (const day of Object.keys(stock.days)) stock.days[day] = Math.min(1,stock.days[day]);
    }
    const ymds = Object.keys(stock.days).filter(day => stock.days[day] === 0).sort();
    return NextResponse.json(
      { ymds, capacity:stock.capacity, remainingByDate:stock.days, error: null },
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
