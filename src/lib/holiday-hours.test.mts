import assert from "node:assert/strict";
import test from "node:test";
import { holidayHoursActive, holidayOpeningHours, holidayDisplayRows, regularPublicHours } from "./holiday-hours.ts";
import type { BusinessHours } from "../data/site";

test("holiday dates include all of January 4 in Eastern time", () => {
  assert.equal(holidayHoursActive(new Date("2026-12-21T04:59:59Z")), false);
  assert.equal(holidayHoursActive(new Date("2026-12-21T05:00:00Z")), true);
  assert.equal(holidayHoursActive(new Date("2027-01-05T04:59:59Z")), true);
  assert.equal(holidayHoursActive(new Date("2027-01-05T05:00:00Z")), false);
});
test("Christmas closure and New Year hours are explicit dated overrides", () => {
  for (const date of ["2026-12-24", "2026-12-25"]) {
    const row = holidayOpeningHours.find(row => row.validFrom === date);
    assert.deepEqual([row?.opens, row?.closes, row?.validThrough], ["00:00", "00:00", date]);
  }
  for (const date of ["2026-12-31", "2027-01-01"]) {
    const row = holidayOpeningHours.find(row => row.validFrom === date);
    assert.deepEqual([row?.opens, row?.closes], ["10:00", "15:30"]);
  }
  assert.equal(holidayOpeningHours.find(row => row.validFrom === "2027-01-04")?.closes,"16:00");
  assert.equal(holidayDisplayRows.filter(row => row.closed).length, 2);
});
test("stale holiday setting returns to prior public regular hours but staff edits are preserved", () => {
  const times = ["10:00 AM - 4:00 PM", "10:00 AM - 4:00 PM", "10:00 AM - 4:00 PM", "10:00 AM - 3:30 PM", "10:00 AM - 3:30 PM", "10:00 AM - 6:00 PM", "Private parties all day"];
  const days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
  const stored: BusinessHours[] = days.map((day, i) => ({day, hours: times[i], closed: false}));
  const after = new Date("2027-01-05T05:00:00Z");
  assert.equal(regularPublicHours(stored, after)[0].hours, "9:00 AM - 11:30 AM");
  assert.equal(regularPublicHours(stored, after)[1].closed, true);
  const changed = stored.map((row, i) => i === 3 ? {...row, hours: "11:00 AM - 5:00 PM"} : row);
  assert.equal(regularPublicHours(changed, after), changed);
});
