// Customer-facing holiday calendar, based on the owner-approved flyer.
// All dates use the Greenwood (Eastern) calendar, not the server's timezone.
import type { BusinessHours } from "../data/site";

export const HOLIDAY_START = "2026-12-21";
export const HOLIDAY_END = "2027-01-04";

const dateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit",
});
export function easternDate(date: Date) {
  const parts = Object.fromEntries(dateFormatter.formatToParts(date).map(part => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}
export function holidayHoursActive(date = new Date()) {
  const day = easternDate(date);
  return day >= HOLIDAY_START && day <= HOLIDAY_END;
}

export const holidayDisplayRows = [
  { day: "Monday–Wednesday", hours: "10:00 AM - 4:00 PM" },
  { day: "Christmas Eve (Dec 24)", hours: "Closed", closed: true },
  { day: "Christmas Day (Dec 25)", hours: "Closed", closed: true },
  { day: "New Year's Eve (Dec 31)", hours: "10:00 AM - 3:30 PM" },
  { day: "New Year's Day (Jan 1)", hours: "10:00 AM - 3:30 PM" },
  { day: "Saturday", hours: "10:00 AM - 6:00 PM" },
  { day: "Sunday", hours: "Private parties all day" },
] satisfies BusinessHours[];

// The public weekly table before the winter-break hours were entered.
// Only fall back to it if the stored table STILL matches the holiday
// schedule; a later staff edit remains authoritative.
const regularBeforeHoliday: BusinessHours[] = [
  { day: "Monday", hours: "9:00 AM - 11:30 AM" },
  { day: "Tuesday", hours: "Closed", closed: true },
  { day: "Wednesday", hours: "9:30 AM - 5:00 PM" },
  { day: "Thursday", hours: "9:00 AM - 5:00 PM" },
  { day: "Friday", hours: "11:00 AM - 6:00 PM" },
  { day: "Saturday", hours: "10:00 AM - 6:00 PM" },
  { day: "Sunday", hours: "Private parties all day" },
];
const temporaryWeeklyTable = [
  "10:00 AM - 4:00 PM", "10:00 AM - 4:00 PM", "10:00 AM - 4:00 PM",
  "10:00 AM - 3:30 PM", "10:00 AM - 3:30 PM", "10:00 AM - 6:00 PM",
  "Private parties all day",
];
export function regularPublicHours(rows: BusinessHours[], date = new Date()): BusinessHours[] {
  const matchesTemporary = rows.length === temporaryWeeklyTable.length &&
    rows.every((row, index) => !row.closed && row.day === regularBeforeHoliday[index].day &&
      row.hours === temporaryWeeklyTable[index]);
  return easternDate(date) >= HOLIDAY_START && matchesTemporary ? regularBeforeHoliday : rows;
}

// Explicit dated overrides prevent crawlers interpreting the two closed
// Christmas dates as a permanent Thursday/Friday closure.
const holidayDates = [
  ["2026-12-21", "10:00", "16:00"], ["2026-12-22", "10:00", "16:00"],
  ["2026-12-23", "10:00", "16:00"], ["2026-12-24", "00:00", "00:00"],
  ["2026-12-25", "00:00", "00:00"], ["2026-12-26", "10:00", "18:00"],
  ["2026-12-28", "10:00", "16:00"], ["2026-12-29", "10:00", "16:00"],
  ["2026-12-30", "10:00", "16:00"], ["2026-12-31", "10:00", "15:30"],
  ["2027-01-01", "10:00", "15:30"], ["2027-01-02", "10:00", "18:00"],
  ["2027-01-04", "10:00", "16:00"],
] as const;
export const holidayOpeningHours = holidayDates.map(([date, opens, closes]) => ({
  "@type": "OpeningHoursSpecification",
  validFrom: date, validThrough: date, opens, closes,
}));
