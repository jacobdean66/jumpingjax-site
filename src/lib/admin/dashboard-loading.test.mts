import test from "node:test";
import assert from "node:assert/strict";
import { loadScheduleEvents } from "./schedule";
import { loadAdminFacilityBookings, loadPartyTaskBookings } from "./operations";

const day = "2027-01-03";
const id = "11111111-1111-4111-8111-111111111111";
const party = { id, status: "confirmed", customer_name: "Guest", child_name: "Example", total: 250,
  start_time: day+"T15:00:00Z", readable_date: day, readable_time: "10 AM" };

async function fixture(rows: Record<string,object[]>, run: (requests: URL[])=>Promise<void>) {
  const requests: URL[] = [];
  const original = global.fetch;
  const env = process.env;
  try {
    process.env = {...env, NEXT_PUBLIC_SUPABASE_URL:"https://example.test", SUPABASE_SERVICE_ROLE_KEY:"test"};
    global.fetch = async input => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      requests.push(url);
      return Response.json(rows[url.pathname.split("/").at(-1)!] ?? []);
    };
    await run(requests);
  } finally {
    global.fetch = original;
    process.env = env;
  }
}

test("schedule includes day 30 across a year boundary and skips expired rental item reads",async()=>{
  const rental = {event_date:"2026-12-05",status:"approved",customer_name:"Example",rental_item:"castle"};
  await fixture({bookings:[{...rental,id:1,span_days:30},{...rental,id:2,span_days:29}]},async requests=>{
    const events=await loadScheduleEvents({from:day,to:day});
    assert.equal(requests.find(u=>u.pathname.endsWith("/bookings"))?.searchParams.get("event_date"),"gte.2026-12-05");
    assert.equal(requests.find(u=>u.pathname.endsWith("/booking_rental_items"))?.searchParams.get("booking_id"),"in.(1)");
    assert.deepEqual(events.map(e=>e.bookingId),["1"]);
  });
});

test("front desk reads only parties and payments, and the full dashboard reuses the same ledger",async()=>{
  await fixture({facility_bookings:[party],booking_payment_entries:[{id:"entry",booking_id:id,status:"posted",amount_cents:5000, payment_purpose:"deposit"}]},async requests=>{
    const filters={from:day,to:day,status:"all",search:"Example"};
    const [task]=await loadPartyTaskBookings(filters);
    assert.deepEqual(requests.map(r=>r.pathname.split("/").at(-1)),["facility_bookings","booking_payment_entries"]);
    requests.length=0;
    const {bookings:[full]}=await loadAdminFacilityBookings(filters);
    assert.equal(requests.filter(u=>u.pathname.endsWith("/booking_payment_entries")).length,1);
    assert.equal(full.paymentHistory[0].amount,50);
    assert.equal(task.paymentEntries[0].amountCents,5000);
    for(const key of Object.keys(task) as (keyof typeof task)[]) assert.deepEqual(task[key],full[key]);
  });
});
