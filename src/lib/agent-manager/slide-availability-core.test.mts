import test from "node:test";
import assert from "node:assert/strict";
import type { Rental } from "@/data/rentals";
import { nextWeekendDates, summarizeSlideBlocks } from "./slide-availability-core";

test("next weekend uses the Jumping Jax business calendar", () => {
  assert.deepEqual(nextWeekendDates(new Date("2026-11-28T16:00:00Z")), {
    saturday: "2026-12-05", sunday: "2026-12-06",
  });
});

test("booking spans and rental line items block the corresponding slide dates", () => {
  const rentals = [
    { slug: "dry-slide", title: "Dry Slide", categoryId: "slides" },
    { slug: "water-slide", title: "Water Slide", categoryId: "water-slides" },
    { slug: "bounce", title: "Bounce", categoryId: "bounce-houses" },
  ] as Rental[];
  const result = summarizeSlideBlocks(rentals, [
    { event_date: "2026-12-04", span_days: 2, rental_item: "dry-slide" },
    { event_date: "2026-12-06", span_days: 1, rental_item: null,
      booking_rental_items: [{ rental_item: "water-slide" }] },
  ], "2026-12-05", "2026-12-06");
  assert.deepEqual(result, [
    { slug: "dry-slide", title: "Dry Slide", category: "slides", blockedSaturday: true, blockedSunday: false },
    { slug: "water-slide", title: "Water Slide", category: "water-slides", blockedSaturday: false, blockedSunday: true },
  ]);
});
