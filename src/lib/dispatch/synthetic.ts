// Invented people, customers, addresses and equipment for testing. No real
// person, order or phone number. The day is built around `now`, so the first
// delivery window always opens about an hour after the day is created.

import type { ChecklistItem, EquipmentUnit, GeoPoint, Job, PaymentInfo, Settings, TimeWindow, World } from "./types";

const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;

/** Sign-in names for the invented staff. The password comes from the environment, never from this file. */
export const SYNTHETIC_ACCOUNTS: ReadonlyArray<{ username: string; employeeId: string }> = [
  { username: "alex", employeeId: "driver:alex" },
  { username: "sam", employeeId: "driver:sam" },
  { username: "dana", employeeId: "dispatch:dana" },
  { username: "owner", employeeId: "owner:demo" },
];

const SETUP_CHECKLIST: ChecklistItem[] = [
  { id: "anchor", title: "Every anchor point staked or weighted" },
  { id: "blower", title: "Blower connected, tube tight, cord on a GFCI outlet" },
  { id: "inflate", title: "Fully inflated and checked for leaks" },
  { id: "clear", title: "Area clear of branches, wires and slopes" },
  { id: "rules", title: "Safety rules explained to the customer" },
];

export function syntheticWorld(now: number, date: string, settings: Settings): World {
  const world: World = {
    date, generatedAt: now, settings: { ...settings }, depot: { lat: 34.19, lon: -82.16 },
    jobs: [], units: [], crews: [], vehicles: [], employees: [], shifts: [], tracks: [], announcements: [], contactLog: [],
    trips: [], courses: [], trainingRecords: [], incidents: [],
  };
  world.employees = [
    { id: "driver:alex", name: "Alex Rivera (demo)", role: "driver" },
    { id: "driver:riley", name: "Riley Brooks (demo)", role: "driver" },
    { id: "driver:sam", name: "Sam Carter (demo)", role: "driver" },
    { id: "dispatch:dana", name: "Dana Lee (demo)", role: "dispatcher" },
    { id: "owner:demo", name: "Demo Owner", role: "owner" },
  ];
  world.vehicles = [
    { id: "truck-a", name: "Truck A", kind: "truck" },
    { id: "truck-b", name: "Truck B", kind: "truck" },
    { id: "trailer-short", name: "Short trailer", kind: "trailer", capacity: 3 },
    { id: "trailer-long", name: "Long trailer", kind: "trailer", capacity: 4 },
  ];
  world.crews = [
    { id: "crew-1", name: "Crew 1", memberIds: ["driver:alex", "driver:riley"], truckId: "truck-a", trailerId: "trailer-short" },
    { id: "crew-2", name: "Crew 2", memberIds: ["driver:sam"], truckId: "truck-b", trailerId: "trailer-long" },
  ];
  world.shifts = world.employees
    .filter((person) => person.role === "driver")
    .map((person) => ({ employeeId: person.id, scheduled: { start: now - HOUR, end: now + 10 * HOUR }, breaks: [], trackingConsent: false }));
  world.announcements = [
    { id: "a1", title: "Demo data", body: "Every customer, address and order in this app is invented for testing.", at: now },
  ];
  world.courses = [
    { id: "anchoring", title: "Anchoring and wind limits", required: true, validDays: 365 },
    { id: "electrical", title: "Blowers, cords and GFCI outlets", required: true, validDays: 365 },
    { id: "towing", title: "Trailer hitching and towing", required: true },
    { id: "customer", title: "Customer handover and safety briefing", required: false },
  ];
  for (const person of ["driver:alex", "driver:riley", "driver:sam"]) {
    for (const course of world.courses) {
      if (!course.required || (person === "driver:riley" && course.id === "towing")) continue;
      world.trainingRecords.push({
        id: `seed-${person}-${course.id}`, employeeId: person, courseId: course.id, completedAt: now - 30 * DAY, recordedBy: "Demo Owner",
      });
    }
  }

  const unit = (number: string, name: string, category: string): EquipmentUnit => ({
    id: `unit-${number}`, barcode: `JJX-${number}`, name, category, status: "available", history: [],
    size: category === "Inflatable" ? (name === "Obstacle Course" ? 2 : 1) : 0,
  });
  world.units = [
    unit("0001", "Castle Bounce House", "Inflatable"), unit("0101", "Blower 1", "Blower"),
    unit("0002", "Tropical Water Slide", "Inflatable"), unit("0102", "Blower 2", "Blower"),
    unit("0003", "Obstacle Course", "Inflatable"), unit("0103", "Blower 3", "Blower"),
    unit("0004", "Popcorn Machine", "Concession"), unit("0005", "Combo Jumper", "Inflatable"),
    unit("0006", "Toddler Playland", "Inflatable"), unit("0104", "Blower 4", "Blower"),
  ];
  world.units[9].status = "maintenance";

  const hours = (from: number, to: number): TimeWindow => ({ start: now + from * HOUR, end: now + to * HOUR });
  const paid: PaymentInfo = { status: "paid", balanceCents: 0 };
  const order = (
    ref: string, name: string, street: string, location: GeoPoint, numbers: string[], delivery: TimeWindow, pickup: TimeWindow,
    crew: string | undefined, sequence: [number, number], payment: PaymentInfo = paid, instructions?: string,
  ) => {
    const ids = numbers.map((number) => `unit-${number}`);
    const units = world.units.filter((candidate) => ids.includes(candidate.id));
    for (const booked of units) {
      booked.status = "allocated";
      booked.orderRef = ref;
    }
    const job = (kind: Job["kind"], window: TimeWindow, place: number): Job => ({
      id: `${ref}-${kind}`, kind, orderRef: ref,
      customer: { name, address: `${street}, Sampletown, SC 00000`, location: { ...location }, ...(instructions ? { instructions } : {}), canContact: true },
      window, status: kind === "delivery" ? "assigned" : "scheduled", ...(crew ? { crewId: crew } : {}), sequence: place,
      items: ids.flatMap((id) => units.filter((candidate) => candidate.id === id)).map((booked) => ({
        unitId: booked.id, name: booked.name, barcode: booked.barcode, loaded: false, missingAtLoad: false, collected: false, verified: false,
      })),
      checklist: kind === "delivery" ? SETUP_CHECKLIST.map((step) => ({ ...step })) : [],
      photos: [], payment: { ...payment }, documents: { agreementSigned: true, waiverVerified: true, agreementAvailable: true },
      exceptions: [], timeline: [], emergency: false,
    });
    world.jobs.push(job("delivery", delivery, sequence[0]), job("pickup", pickup, sequence[1]));
  };
  order("T-1001", "Test Customer Maple", "100 Example Park Rd", { lat: 34.2105, lon: -82.1402 }, ["0001", "0101"],
    hours(1, 2.5), hours(7, 8.5), "crew-1", [1, 3], { status: "partial", balanceCents: 7500 },
    "Back yard, gate on the left. Outlet by the patio. Friendly dog.");
  order("T-1002", "Test Customer Oak", "22 Sample Church St", { lat: 34.1701, lon: -82.1955 }, ["0002", "0102"],
    hours(2.5, 4), hours(8.5, 10), "crew-1", [2, 4], paid, "Water hookup at the side of the building.");
  order("T-1003", "Test Customer Pine", "7 Placeholder Ln", { lat: 34.2302, lon: -82.111 }, ["0003", "0103"],
    hours(1.5, 3), hours(7.5, 9), "crew-2", [1, 2]);
  order("T-1004", "Test Customer Birch", "450 Mockingbird Test Ave", { lat: 34.1503, lon: -82.1304 }, ["0004"],
    hours(3, 4.5), hours(9, 10), undefined, [0, 0], { status: "unpaid", balanceCents: 12000 });
  return world;
}

/** A one-page PDF with plain text, built by hand so the sample needs no files. */
export function samplePdf(lines: string[]): Uint8Array {
  const clean = (text: string) => text.replace(/[^\x00-\x7f]/g, "").replaceAll("\\", "").replaceAll("(", "[").replaceAll(")", "]");
  let stream = "BT /F1 14 Tf 56 730 Td 20 TL\n";
  for (const line of lines) stream += `(${clean(line)}) Tj T*\n`;
  stream += "ET";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let text = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((body, index) => {
    offsets.push(text.length);
    text += `${index + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = text.length;
  text += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) text += `${String(offset).padStart(10, "0")} 00000 n \n`;
  text += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(text);
}
