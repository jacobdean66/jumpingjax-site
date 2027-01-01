import assert from "node:assert/strict";
import { after, test } from "node:test";

import {
  AUTO_PLAN_IN_PROGRESS_MESSAGE,
  autoPlanDeliveriesForDate,
  collectAutoPlanRouteItems,
  isAutoPlanLockedRouteStatus,
  type AdminDeliveriesResult,
  type AdminDeliveryWorkTask,
} from "./deliveries";
import { runRoutePlannerAgent } from "./route-planner-agent";

// Synthetic data only. Every request is answered by the in-memory store below;
// any request to another origin fails the test.
const DATE = "2026-07-18";
const previousFetch = globalThis.fetch;
const previousEnv = {
  NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
  SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
  ROUTE_PLANNER_PAID_MAPS_ENABLED: process.env.ROUTE_PLANNER_PAID_MAPS_ENABLED,
};
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://synthetic-route-db.test";
process.env.SUPABASE_SERVICE_ROLE_KEY = "synthetic-route-key";
process.env.ROUTE_PLANNER_PAID_MAPS_ENABLED = "false";
after(() => {
  globalThis.fetch = previousFetch;
  for (const [key, value] of Object.entries(previousEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

function task(
  overrides: Partial<AdminDeliveryWorkTask> & Pick<AdminDeliveryWorkTask, "itemId" | "workType">,
): AdminDeliveryWorkTask {
  return {
    id: `${overrides.itemId}:${overrides.workType}`,
    bookingId: `booking-${overrides.itemId}`,
    workDate: DATE,
    workTime: null,
    truck: null,
    trailerLoad: null,
    sequence: null,
    plannedArrivalTime: null,
    plannedSetupStart: null,
    plannedSetupEnd: null,
    routeStatus: null,
    routeNotes: null,
    customerName: "Synthetic Customer",
    customerEmail: null,
    customerPhone: null,
    bookingStatus: "approved",
    eventDate: DATE,
    eventStartTime: "15:00",
    eventAddress: `${overrides.itemId} Synthetic St, Greenwood, SC`,
    distanceMiles: 4,
    rentalName: "Combo",
    rentalItem: "combo",
    isBigSlide: false,
    spanDays: 1,
    setupLocation: null,
    setupSurface: null,
    setupAccess: null,
    setupNotes: null,
    requestedDeliveryWindow: null,
    paymentMethod: null,
    total: null,
    paymentConfirmedAt: null,
    paymentConfirmedBy: null,
    paymentConfirmationNotes: null,
    estimatedSetupMinutes: 45,
    singleStopMapUrl: null,
    crossDateLabel: null,
    warnings: [],
    ...overrides,
  };
}

function deliveries(tasks: AdminDeliveryWorkTask[]): AdminDeliveriesResult {
  return {
    date: DATE,
    dates: [DATE],
    bookings: [],
    tasks,
    unscheduled: [],
    warnings: [],
    summary: {
      bookingCount: 0,
      inflatableCount: 0,
      bigSlideCount: 0,
      fridayDeliveryCount: 0,
      estimatedSetupMinutes: 0,
      deliveryTaskCount: 0,
      pickupTaskCount: 0,
      unscheduledCount: 0,
    },
    routeUrl: null,
  };
}

type Patch = Record<string, string | number | null>;

async function plan(tasks: AdminDeliveryWorkTask[]) {
  const patches = new Map<string, Patch>();
  const result = await autoPlanDeliveriesForDate(
    DATE,
    { selectedDates: [DATE] },
    {
      loadDeliveries: async () => deliveries(tasks),
      loadMatrix: async () => new Map(),
      updateItem: async (itemId, patch, workType) => {
        patches.set(`${itemId}:${workType}`, patch);
      },
    },
  );
  return { result, patches };
}

test("only statuses past planned lock a task", () => {
  for (const status of ["on-the-way", "delivered", "setup-complete", " On-The-Way "]) {
    assert.equal(isAutoPlanLockedRouteStatus("delivery", status), true, status);
  }
  for (const status of ["on-the-way", "picked-up"]) {
    assert.equal(isAutoPlanLockedRouteStatus("pickup", status), true, status);
  }
  for (const status of [null, undefined, "", "planned", "unassigned", "picked-up"]) {
    assert.equal(isAutoPlanLockedRouteStatus("delivery", status), false, String(status));
  }
  for (const status of [null, "planned", "delivered", "setup-complete"]) {
    assert.equal(isAutoPlanLockedRouteStatus("pickup", status), false, String(status));
  }
});

test("date-level auto-plan never writes to started or finished deliveries", async () => {
  for (const routeStatus of ["on-the-way", "delivered", "setup-complete"]) {
    const { result, patches } = await plan([
      task({
        itemId: "started", workType: "delivery", routeStatus,
        truck: "truck-1", sequence: 1, trailerLoad: 1,
        plannedArrivalTime: "09:00", plannedSetupStart: "09:00", plannedSetupEnd: "09:45",
      }),
      task({ itemId: "open", workType: "delivery", routeStatus: "planned", truck: "truck-2", sequence: 1 }),
      task({ itemId: "new", workType: "delivery" }),
    ]);

    assert.deepEqual([...patches.keys()].sort(), ["new:delivery", "open:delivery"], routeStatus);
    assert.equal(result.deliveryPlannedCount, 2);
    assert.equal(result.lockedCount, 1);
    for (const patch of patches.values()) assert.equal(patch.delivery_route_status, "planned");
  }
});

test("date-level auto-plan never writes to started or finished pickups", async () => {
  for (const routeStatus of ["on-the-way", "picked-up"]) {
    const { result, patches } = await plan([
      task({ itemId: "started", workType: "pickup", routeStatus, truck: "truck-1", sequence: 1, trailerLoad: 1 }),
      task({ itemId: "open", workType: "pickup", routeStatus: "planned", truck: "truck-1", sequence: 2 }),
    ]);

    assert.deepEqual([...patches.keys()], ["open:pickup"], routeStatus);
    assert.equal(result.pickupPlannedCount, 1);
    assert.equal(result.lockedCount, 1);
  }
});

test("a finished delivery does not freeze the same item's pickup, and the reverse", async () => {
  const { patches } = await plan([
    task({ itemId: "same-day", workType: "delivery", routeStatus: "setup-complete", truck: "truck-1", sequence: 1 }),
    task({ itemId: "same-day", workType: "pickup", routeStatus: "planned" }),
    task({ itemId: "other", workType: "delivery", routeStatus: "planned" }),
    task({ itemId: "other", workType: "pickup", routeStatus: "picked-up", truck: "truck-2", sequence: 1 }),
  ]);
  assert.deepEqual([...patches.keys()].sort(), ["other:delivery", "same-day:pickup"]);
});

test("a day where every stop is started or finished writes nothing", async () => {
  let matrixCalls = 0;
  let writes = 0;
  const result = await autoPlanDeliveriesForDate(DATE, { selectedDates: [DATE] }, {
    loadDeliveries: async () => deliveries([
      task({ itemId: "a", workType: "delivery", routeStatus: "delivered", truck: "truck-1", sequence: 1 }),
      task({ itemId: "b", workType: "pickup", routeStatus: "picked-up", truck: "truck-2", sequence: 1 }),
    ]),
    loadMatrix: async () => { matrixCalls++; return new Map(); },
    updateItem: async () => { writes++; },
  });
  assert.equal(writes, 0);
  assert.equal(matrixCalls, 0);
  assert.equal(result.plannedCount, 0);
  assert.equal(result.lockedCount, 2);
  assert.equal(result.message, AUTO_PLAN_IN_PROGRESS_MESSAGE);
});

test("started stops keep their truck slot, order and time when the rest is planned", async () => {
  // truck-1 holds 3. Two started stops already use sequence 1 and 2 on it.
  const { patches } = await plan([
    task({
      itemId: "s1", workType: "delivery", routeStatus: "setup-complete",
      truck: "truck-1", sequence: 1, plannedSetupEnd: "09:00",
    }),
    task({
      itemId: "s2", workType: "delivery", routeStatus: "on-the-way",
      truck: "truck-1", sequence: 2, plannedSetupEnd: "10:30",
      eventAddress: "Started Stop Rd, Greenwood, SC",
    }),
    task({ itemId: "p1", workType: "delivery", eventStartTime: null }),
    task({ itemId: "p2", workType: "delivery", eventStartTime: null }),
    task({ itemId: "p3", workType: "delivery", eventStartTime: null }),
    task({ itemId: "p4", workType: "delivery", eventStartTime: null }),
    task({ itemId: "p5", workType: "delivery", eventStartTime: null }),
  ]);

  const planned = [...patches.values()];
  assert.equal(planned.length, 5);
  const onTruck1 = planned.filter((patch) => patch.delivery_truck === "truck-1");
  // truck-2 (holds 4) fills first; the one place left on truck-1 comes after
  // the two started stops instead of reusing their positions.
  assert.equal(onTruck1.length, 1);
  assert.equal(onTruck1[0]?.delivery_sequence, 3);
  // It cannot start before the started stop ahead of it is due to finish.
  assert.ok(String(onTruck1[0]?.planned_setup_start) >= "10:30");
  const onTruck2 = planned.filter((patch) => patch.delivery_truck === "truck-2");
  assert.deepEqual(onTruck2.map((patch) => patch.delivery_sequence).sort(), [1, 2, 3, 4]);
});

test("single-date fallback skips started items that have no task row", () => {
  const base = {
    bookingId: "booking-1", deliveryDate: null, eventDate: DATE, eventAddress: "1 Synthetic St",
    eventStartTime: "14:00", distanceMiles: 3, isBigSlide: false, estimatedSetupMinutes: 45,
  };
  const items = collectAutoPlanRouteItems([
    { ...base, itemId: "started", deliveryRouteStatus: "delivered" },
    { ...base, itemId: "planned", deliveryRouteStatus: "planned" },
    { ...base, itemId: "blank" },
  ], DATE, true);
  assert.deepEqual(items.map((item) => item.itemId), ["planned", "blank"]);
});

// --- Automatic hook path: runRoutePlannerAgent -> real loader -> real write ---

type ItemRow = Record<string, string | number | null>;

function itemRow(id: string, overrides: ItemRow = {}): ItemRow {
  return {
    id, booking_id: `b-${id}`, rental_item: "combo", rental_name: "Combo",
    delivery_date: DATE, delivery_truck: null, trailer_load: null, delivery_sequence: null,
    planned_arrival_time: null, planned_setup_start: null, planned_setup_end: null,
    estimated_setup_minutes: 45, delivery_route_status: null, delivery_route_notes: null,
    pickup_date: DATE, pickup_time: null, pickup_truck: null, pickup_trailer_load: null,
    pickup_sequence: null, pickup_route_status: null, pickup_route_notes: null,
    ...overrides,
  };
}

function bookingRow(id: string) {
  return {
    id: `b-${id}`, status: "approved", customer_name: `Synthetic ${id}`, customer_email: null,
    customer_phone: null, rental_item: "combo", rental_name: "Combo", event_date: DATE,
    duration: null, span_days: 1, event_address: `${id} Synthetic St, Greenwood, SC`,
    delivery_time: null, event_start_time: "15:00", requested_delivery_window: null,
    distance_miles: 4, delivery_fee: null, mileage_fee: null, setup_location: null,
    setup_surface: null, setup_access: null, customer_arrival_note: null, setup_notes: null,
    payment_method: null, subtotal: null, total: null, payment_confirmed_at: null,
    payment_confirmed_by: null, payment_confirmation_notes: null, google_calendar_event_id: null,
    delivery_truck: null, delivery_sequence: null, planned_arrival_time: null,
    planned_setup_start: null, planned_setup_end: null, estimated_setup_minutes: null,
    delivery_route_status: null, delivery_route_notes: null,
  };
}

/** Minimal PostgREST stand-in that honours the status guard on writes. */
function installStore(rows: ItemRow[], beforeWrite?: (store: Map<string, ItemRow>) => void) {
  const store = new Map(rows.map((row) => [String(row.id), { ...row }]));
  const snapshot = rows.map((row) => ({ ...row }));
  const writes: Array<{ id: string; applied: boolean; patch: ItemRow }> = [];
  globalThis.fetch = async (input, init) => {
    const url = new URL(String(input));
    assert.equal(url.origin, "https://synthetic-route-db.test", "Unexpected external request");
    if (url.pathname.endsWith("/bookings")) {
      assert.equal(init?.method ?? "GET", "GET");
      return Response.json(snapshot.map((row) => bookingRow(String(row.id))));
    }
    assert.ok(url.pathname.endsWith("/booking_rental_items"), url.pathname);
    if ((init?.method ?? "GET") === "GET") return Response.json(snapshot);
    assert.equal(init?.method, "PATCH");
    beforeWrite?.(store);
    const id = url.searchParams.get("id")?.replace(/^eq\./, "") ?? "";
    const guard = url.searchParams.get("or") ?? "";
    const match = guard.match(/^\((\w+)\.is\.null,(\w+)\.not\.in\.\(([^)]*)\)\)$/);
    assert.ok(match, `Write is missing the progress guard: ${guard}`);
    assert.equal(match[1], match[2]);
    const row = store.get(id);
    const current = row?.[match[1]!];
    const applied = Boolean(row) && (current == null || !match[3]!.split(",").includes(String(current)));
    const patch = JSON.parse(String(init?.body)) as ItemRow;
    assert.ok(match[1]! in patch, "Guard column must match the kind of work being planned");
    if (applied) Object.assign(row!, patch);
    writes.push({ id, applied, patch });
    return new Response(null, { status: 204 });
  };
  return { store, writes };
}

const startedDelivery = itemRow("started", {
  delivery_truck: "truck-2", trailer_load: 1, delivery_sequence: 1,
  planned_arrival_time: "09:15", planned_setup_start: "09:15", planned_setup_end: "10:00",
  delivery_route_status: "on-the-way", delivery_route_notes: "Driver note",
  pickup_truck: "truck-2", pickup_trailer_load: 1, pickup_sequence: 4,
  pickup_route_status: "picked-up", pickup_route_notes: "Done",
});

test("a booking change mid-day leaves started and finished work exactly as it was", async () => {
  const done = itemRow("done", {
    delivery_truck: "truck-1", trailer_load: 1, delivery_sequence: 2,
    planned_arrival_time: "08:00", planned_setup_start: "08:00", planned_setup_end: "08:45",
    delivery_route_status: "setup-complete",
  });
  const { store, writes } = installStore([startedDelivery, done, itemRow("fresh")]);

  const results = await runRoutePlannerAgent({
    bookingId: "b-fresh", eventDates: [DATE], trigger: "rental.edited",
  });

  assert.deepEqual(results.map((value) => value.ok), [true]);
  assert.deepEqual(store.get("started"), startedDelivery);
  // The finished delivery is untouched; only its not-yet-started pickup is planned.
  const doneAfter = store.get("done")!;
  for (const key of Object.keys(done).filter((key) => !key.startsWith("pickup_"))) {
    assert.equal(doneAfter[key], done[key], key);
  }
  assert.equal(doneAfter.pickup_route_status, "planned");
  assert.equal(store.get("fresh")?.delivery_route_status, "planned");
  assert.equal(store.get("fresh")?.pickup_route_status, "planned");
  assert.equal(writes.some((write) => write.id === "started"), false);
  assert.equal(writes.every((write) => write.applied), true);
});

test("a stop the driver starts while planning is running is not overwritten", async () => {
  const racing = itemRow("racing", {
    delivery_truck: "truck-2", delivery_sequence: 1, delivery_route_status: "planned",
    pickup_truck: "truck-2", pickup_sequence: 1, pickup_route_status: "planned",
  });
  let started: ItemRow | null = null;
  const { store, writes } = installStore([racing], (rows) => {
    if (started) return;
    // The plan was loaded with "planned"; the driver taps "On the way" before the write.
    started = Object.assign(rows.get("racing")!, {
      delivery_route_status: "on-the-way", pickup_route_status: "on-the-way",
    });
    started = { ...started };
  });

  const results = await runRoutePlannerAgent({
    bookingId: "b-racing", eventDates: [DATE], trigger: "rental.confirmed",
  });

  assert.deepEqual(results.map((value) => value.ok), [true]);
  assert.equal(writes.length, 2);
  assert.equal(writes.some((write) => write.applied), false);
  assert.deepEqual(store.get("racing"), started);
});
