import "server-only";
import { RENTAL_INVENTORY_BLOCKING_STATUSES } from "@/lib/bookings/rental-lifecycle";
import { rentalDatePlusDays } from "@/lib/rentals/rental-period";
import { loadWebsiteRentals } from "@/lib/rentals/public-catalog";
import { createServiceRoleClient } from "@/lib/supabase/admin";
import { nextWeekendDates, summarizeSlideBlocks, type SlideBookingRow } from "./slide-availability-core";

export function isNextWeekendSlideQuestion(question: string): boolean {
  return /\b(?:slides?|waterslides?|water slides?)\b/i.test(question) &&
    /\b(?:next|upcoming) weekend\b/i.test(question);
}

export async function readNextWeekendSlideEvidence() {
  const observedAt = new Date().toISOString();
  const revision = process.env.VERCEL_GIT_COMMIT_SHA ?? null;
  const { saturday, sunday } = nextWeekendDates(new Date());
  try {
    const rentals = await loadWebsiteRentals();
    const from = rentalDatePlusDays(saturday, -29);
    const result = await createServiceRoleClient().from("bookings")
      .select("event_date, span_days, rental_item, booking_rental_items(rental_item)", { count: "exact" })
      .in("status", RENTAL_INVENTORY_BLOCKING_STATUSES)
      .gte("event_date", from)
      .lte("event_date", sunday)
      .range(0, 999);
    if (result.error || result.count === null || result.count > 1000 ||
        !result.data || result.data.length !== result.count) throw result.error ?? new Error("Incomplete booking read");
    return { status: "observed" as const, observedAt, revision, saturday, sunday,
      items: summarizeSlideBlocks(rentals, result.data as SlideBookingRow[], saturday, sunday) };
  } catch (error) {
    console.error("[permanent-agent] slide availability evidence unavailable", error);
    return { status: "unavailable" as const, observedAt, revision, saturday, sunday };
  }
}
