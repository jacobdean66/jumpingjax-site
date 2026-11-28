import type { Rental } from "@/data/rentals";
import { rentalDatePlusDays, rentalReservedDates } from "@/lib/rentals/rental-period";

export type SlideBookingRow = {
  event_date: string;
  span_days: number | null;
  rental_item: string | null;
  booking_rental_items?: Array<{ rental_item: string | null }> | null;
};

export function nextWeekendDates(now: Date): { saturday: string; sunday: string } {
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(now);
  const day = new Date(`${today}T12:00:00Z`).getUTCDay();
  const untilSaturday = (6 - day + 7) % 7 || 7;
  const saturday = rentalDatePlusDays(today, untilSaturday);
  return { saturday, sunday: rentalDatePlusDays(saturday, 1) };
}

export function summarizeSlideBlocks(
  rentals: readonly Rental[], rows: readonly SlideBookingRow[], saturday: string, sunday: string,
) {
  const blocked = new Map<string, Set<string>>();
  for (const row of rows) {
    const dates = rentalReservedDates(row.event_date, Number(row.span_days) || 1);
    const slugs = new Set([row.rental_item, ...(row.booking_rental_items ?? []).map((item) => item.rental_item)]);
    for (const slug of slugs) {
      if (!slug) continue;
      const existing = blocked.get(slug) ?? new Set<string>();
      dates.forEach((date) => existing.add(date));
      blocked.set(slug, existing);
    }
  }
  return rentals
    .filter((rental) => rental.categoryId === "slides" || rental.categoryId === "water-slides")
    .map((rental) => ({
      slug: rental.slug,
      title: rental.title,
      category: rental.categoryId,
      blockedSaturday: blocked.get(rental.slug)?.has(saturday) ?? false,
      blockedSunday: blocked.get(rental.slug)?.has(sunday) ?? false,
    }))
    .sort((a, b) => a.category.localeCompare(b.category) || a.title.localeCompare(b.title));
}
