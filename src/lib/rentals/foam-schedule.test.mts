import test from "node:test";
import assert from "node:assert/strict";
import {foamCalendarDateTimes,readFoamSlots,validFoamStart} from "./foam-schedule.ts";

test("calendar event ends at party end, excluding turnaround", () => {
  for (const [label,end] of [["30 minutes","14:00"],["1 hour","14:30"],["2 hours","15:30"]])
    assert.equal(foamCalendarDateTimes("2027-01-02","13:30:00",label)?.end,"2027-01-02T"+end+":00");
  for (const time of ["07:30","20:30","13:15","Decide later"]) assert.equal(validFoamStart(time),false);
  assert.equal(foamCalendarDateTimes("2027-01-02","20:00","2 hours")?.end,"2027-01-02T22:00:00");
});
test("reject partial, duplicate or invalid availability", () => {
  const rows = Array.from({length:25},(_,i)=>({slot:new Date((480+i*30)*60000).toISOString().slice(11,19),remaining:i%3}));
  assert.deepEqual(readFoamSlots(rows)[0],{time:"08:00",remaining:0});
  assert.throws(()=>readFoamSlots(rows.slice(1)));
  rows[1].remaining=3;
  assert.throws(()=>readFoamSlots(rows));
  rows[1]=rows[0];
  assert.throws(()=>readFoamSlots(rows));
});
