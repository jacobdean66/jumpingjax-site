// The rules for one working day: what each change does, who may make it and
// why a step is refused. Pure functions with no I/O. The phone app applies the
// same rules to its saved copy, so the two must agree step for step; the
// golden replay in rules.test.mts proves it.

import {
  COMMS_KINDS, CONDITIONS, DELIVERY_STEPS, DISPOSITIONS, EVENT_TYPES, EXCEPTION_KINDS, INCIDENT_KINDS, PHOTO_PURPOSES,
  PICKUP_STEPS, SEVERITIES,
  type CommsKind, type Condition, type Crew, type DispatchEvent, type Disposition, type Employee, type EquipmentUnit,
  type ExceptionKind, type GeoPoint, type IncidentKind, type Job, type JobItem, type JobKind, type JobStatus,
  type LocationFix, type Settings, type Shift, type TimeWindow, type UnitStatus, type Vehicle, type World,
} from "./types";

export type RuleErrorKind = "forbidden" | "notFound" | "blocked" | "conflict";

export class RuleError extends Error {
  readonly kind: RuleErrorKind;
  constructor(kind: RuleErrorKind, message: string) {
    super(message);
    this.kind = kind;
    this.name = "RuleError";
  }
  get httpStatus(): number {
    return { forbidden: 403, notFound: 404, blocked: 422, conflict: 409 }[this.kind];
  }
}
const forbidden = (text: string) => new RuleError("forbidden", text);
const notFound = (text: string) => new RuleError("notFound", text);
const blocked = (text: string) => new RuleError("blocked", text);
const conflict = (text: string) => new RuleError("conflict", text);

// MARK: Words shown to people

const STATUS_LABELS: Record<JobStatus, string> = {
  assigned: "Assigned", preparing: "Preparing", loaded: "Loaded", enRoute: "On the way", arrived: "Arrived",
  setupStarted: "Setup started", setupCompleted: "Setup completed", customerAccepted: "Customer accepted",
  completed: "Delivery completed", scheduled: "Pickup scheduled", customerContacted: "Customer contacted",
  inspected: "Equipment inspected", collected: "Equipment collected", returned: "Back at warehouse",
  reconciled: "Inventory reconciled",
};
const CONDITION_LABELS: Record<Condition, string> = { ok: "Good", dirty: "Dirty", damaged: "Damaged", missing: "Missing" };
const DISPOSITION_LABELS: Record<Disposition, string> = { ready: "Ready to rent", cleaning: "Needs cleaning", maintenance: "Needs repair" };
const UNIT_STATUS_LABELS: Record<UnitStatus, string> = {
  available: "Ready to rent", allocated: "Booked", loaded: "On a truck", onSite: "At a customer", collected: "Coming back",
  cleaning: "Needs cleaning", maintenance: "Needs repair", missing: "Missing",
};
const EXCEPTION_LABELS: Record<ExceptionKind, string> = {
  missingEquipment: "Missing equipment", damage: "Damage", customerUnavailable: "Nobody there",
  accessProblem: "Cannot reach the spot", weather: "Weather", other: "Something else",
};
const COMMS_LABELS: Record<CommsKind, string> = {
  call: "Call", text: "Text", onTheWay: "On-the-way notice", etaUpdate: "Arrival time update",
  deliveryConfirmation: "Delivery confirmation", pickupReminder: "Pickup reminder",
};
const INCIDENT_LABELS: Record<IncidentKind, string> = {
  equipmentDamage: "Equipment damage", propertyDamage: "Customer property damage", vehicle: "Vehicle accident or damage",
  injury: "Injury", nearMiss: "Near miss", other: "Something else",
};

// MARK: Small helpers

const EDGE_SPACES = /^[\t\p{Zs}]+|[\t\p{Zs}]+$/gu;
const EDGE_SPACES_AND_LINES = /^[\s\p{Zs}\u0085]+|[\s\p{Zs}\u0085]+$/gu;
const trimSpaces = (text: string) => text.replace(EDGE_SPACES, "");
const trimAll = (text: string) => text.replace(EDGE_SPACES_AND_LINES, "");
/** Two optional values are the same when both are missing or both are equal. */
const same = <T>(a: T | null | undefined, b: T | null | undefined) => (a ?? null) === (b ?? null);
function put<T extends object, K extends keyof T>(target: T, key: K, value: T[K] | null | undefined) {
  if (value === null || value === undefined) delete target[key];
  else target[key] = value;
}

/** Straight-line distance in meters. */
export function metersBetween(from: GeoPoint, to: GeoPoint): number {
  const radius = 6_371_000;
  const rad = Math.PI / 180;
  const dLat = (to.lat - from.lat) * rad;
  const dLon = (to.lon - from.lon) * rad;
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2)
    + Math.cos(from.lat * rad) * Math.cos(to.lat * rad) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return radius * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

const overlaps = (a: TimeWindow, b: TimeWindow) => a.start < b.end && b.start < a.end;
export const managesDispatch = (person: Employee) => person.role !== "driver";
export const isDispatchOnly = (type: string) => type.startsWith("dispatch.");

// MARK: Workflow

export function stepsFor(kind: JobKind): readonly JobStatus[] {
  return kind === "delivery" ? DELIVERY_STEPS : PICKUP_STEPS;
}
function stepIndex(job: Job): number {
  const index = stepsFor(job.kind).indexOf(job.status);
  return index < 0 ? 0 : index;
}
export function isDone(job: Job): boolean {
  const steps = stepsFor(job.kind);
  return job.status === steps[steps.length - 1];
}
export function reached(job: Job, step: JobStatus): boolean {
  const index = stepsFor(job.kind).indexOf(step);
  return index >= 0 && stepIndex(job) >= index;
}

/** What still has to happen before `target`. Empty means the step is open. */
export function missingFor(target: JobStatus, job: Job, crew: Crew | undefined): string[] {
  const missing: string[] = [];
  const names = (items: JobItem[]) => items.map((item) => item.name).join(", ");
  if (target === "enRoute") {
    if (crew?.truckId == null) missing.push("Dispatch has not assigned a truck");
  } else if (job.kind === "delivery" && target === "loaded") {
    const waiting = job.items.filter((item) => !item.loaded && !item.missingAtLoad);
    if (waiting.length) missing.push("Scan onto the truck: " + names(waiting));
  } else if (job.kind === "delivery" && target === "setupStarted") {
    const unchecked = job.items.filter((item) => item.loaded && !item.verified);
    if (unchecked.length) missing.push("Check off at the customer's: " + names(unchecked));
  } else if (job.kind === "delivery" && target === "setupCompleted") {
    const open = job.checklist.filter((step) => step.doneAt == null);
    if (open.length) missing.push(`Finish the setup checklist (${open.length} left)`);
    if (!job.photos.some((photo) => photo.purpose === "setup" || photo.purpose === "delivery")) missing.push("Take a photo of the setup");
  } else if (job.kind === "delivery" && target === "customerAccepted") {
    const absent = job.exceptions.some((problem) => problem.kind === "customerUnavailable");
    if (job.signature == null && !absent) missing.push("Capture the customer's signature, or report that nobody is there");
  } else if (job.kind === "pickup" && target === "inspected") {
    const unchecked = job.items.filter((item) => item.condition == null);
    if (unchecked.length) missing.push("Record the condition of: " + names(unchecked));
    for (const item of job.items) {
      if (item.condition !== "damaged") continue;
      if (!job.photos.some((photo) => photo.purpose === "damage" && same(photo.unitId, item.unitId))) {
        missing.push(`Photograph the damage on ${item.name}`);
      }
    }
  } else if (job.kind === "pickup" && target === "collected") {
    const left = job.items.filter((item) => item.condition !== "missing" && !item.collected);
    if (left.length) missing.push("Scan onto the truck: " + names(left));
  } else if (job.kind === "pickup" && target === "reconciled") {
    const undecided = job.items.filter((item) => item.condition !== "missing" && item.disposition == null);
    if (undecided.length) missing.push("Choose ready, cleaning or maintenance for: " + names(undecided));
  }
  return missing;
}

// MARK: Lookups

const crewById = (world: World, id: string | null | undefined) => (id == null ? undefined : world.crews.find((crew) => crew.id === id));
const crewOf = (world: World, employeeId: string) => world.crews.find((crew) => crew.memberIds.includes(employeeId));
export const employeeById = (world: World, id: string | null | undefined) =>
  id == null ? undefined : world.employees.find((person) => person.id === id);
const vehicleById = (world: World, id: string | null | undefined): Vehicle | undefined =>
  id == null ? undefined : world.vehicles.find((vehicle) => vehicle.id === id);
const shiftOf = (world: World, employeeId: string) => world.shifts.find((shift) => shift.employeeId === employeeId);
function unitByBarcode(world: World, barcode: string): EquipmentUnit | undefined {
  const wanted = trimAll(barcode).toUpperCase();
  return world.units.find((unit) => unit.barcode.toUpperCase() === wanted);
}
const onDuty = (shift: Shift) => shift.clockIn != null && shift.clockOut == null;
const onBreak = (shift: Shift) => onDuty(shift) && shift.breaks.length > 0 && shift.breaks[shift.breaks.length - 1].end == null;

/** A crew's stops in driving order. */
export function routeOf(world: World, crewId: string): Job[] {
  return world.jobs
    .filter((job) => job.crewId === crewId)
    .sort((a, b) => a.sequence - b.sequence || a.window.start - b.window.start || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** Drivers see only their crew's work and the equipment on it. */
export function scopeFor(world: World, person: Employee): World {
  const copy = structuredClone(world);
  copy.viewerId = person.id;
  if (person.role !== "driver") return copy;
  const mine = crewOf(world, person.id);
  copy.jobs = copy.jobs.filter((job) => job.crewId != null && job.crewId === mine?.id);
  const unitIds = new Set(copy.jobs.flatMap((job) => job.items.map((item) => item.unitId)));
  copy.units = copy.units.filter((unit) => unitIds.has(unit.id));
  copy.crews = copy.crews.filter((crew) => crew.id === mine?.id);
  const mates = new Set(mine?.memberIds ?? [person.id]);
  copy.employees = copy.employees.filter((employee) => mates.has(employee.id));
  copy.shifts = copy.shifts.filter((shift) => shift.employeeId === person.id);
  copy.tracks = copy.tracks.filter((track) => track.employeeId === person.id);
  const jobIds = new Set(copy.jobs.map((job) => job.id));
  copy.contactLog = copy.contactLog.filter((entry) => jobIds.has(entry.jobId));
  const vehicleIds = new Set([mine?.truckId, mine?.trailerId].filter((id): id is string => id != null));
  copy.vehicles = copy.vehicles.filter((vehicle) => vehicleIds.has(vehicle.id));
  copy.trips = copy.trips.filter((trip) => mine != null && trip.crewId === mine.id);
  copy.trainingRecords = copy.trainingRecords.filter((record) => record.employeeId === person.id);
  copy.incidents = copy.incidents.filter((incident) => mates.has(incident.reporterId) || (incident.jobId != null && jobIds.has(incident.jobId)));
  return copy;
}

// MARK: Planning (only what the rules need)

const METERS_PER_SECOND = 13.4;
const ROAD_FACTOR = 1.3;
const travelSeconds = (from: GeoPoint, to: GeoPoint) => (metersBetween(from, to) * ROAD_FACTOR) / METERS_PER_SECOND;
const serviceSeconds = (job: Job) => (job.kind === "delivery" ? 45 * 60 : 30 * 60);

type Stop = { jobId: string; etaSeconds: number };

/** Arrival times, in seconds since 1970, for stops visited in the given order. */
function schedule(jobs: Job[], start: GeoPoint, startingAtSeconds: number): Stop[] {
  let time = startingAtSeconds;
  let place = start;
  const result: Stop[] = [];
  for (const job of jobs) {
    if (isDone(job)) continue;
    if (reached(job, "arrived")) {
      time = Math.max(time, startingAtSeconds) + serviceSeconds(job) / 2;
      place = job.customer.location;
      continue;
    }
    time += travelSeconds(place, job.customer.location);
    const arrival = time;
    result.push({ jobId: job.id, etaSeconds: arrival });
    // Arriving early means waiting for the window to open.
    time = Math.max(arrival, job.window.start / 1000) + serviceSeconds(job);
    place = job.customer.location;
  }
  return result;
}

function routeCost(jobs: Job[], start: GeoPoint, atSeconds: number): number {
  let meters = 0;
  let place = start;
  for (const job of jobs) {
    meters += metersBetween(place, job.customer.location);
    place = job.customer.location;
  }
  let lateness = 0;
  for (const stop of schedule(jobs, start, atSeconds)) {
    const job = jobs.find((candidate) => candidate.id === stop.jobId);
    if (job) lateness += Math.max(0, stop.etaSeconds - job.window.end / 1000);
  }
  // A late minute costs far more than a mile.
  return meters + lateness * 200;
}

/** Best order found for the stops not yet started. Stops under way keep their place at the front. */
export function optimizeRoute(jobs: Job[], start: GeoPoint, startingAt: number): string[] {
  const started = (job: Job) => isDone(job) || reached(job, "enRoute");
  const fixed = jobs.filter(started);
  let open = jobs.filter((job) => !started(job));
  const origin = fixed.length ? fixed[fixed.length - 1].customer.location : start;
  const at = startingAt / 1000;
  // Earliest deadline first, then improve by reversing stretches.
  open.sort((a, b) => a.window.end - b.window.end || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  let best = routeCost(open, origin, at);
  let improved = open.length > 1;
  while (improved) {
    improved = false;
    for (let i = 0; i < open.length; i++) {
      for (let j = i + 1; j < open.length; j++) {
        const candidate = [...open.slice(0, i), ...open.slice(i, j + 1).reverse(), ...open.slice(j + 1)];
        const value = routeCost(candidate, origin, at);
        if (value < best - 1) {
          open = candidate;
          best = value;
          improved = true;
        }
      }
    }
  }
  return [...fixed, ...open].map((job) => job.id);
}

/** From the start of delivery to the end of pickup: the time an order needs its equipment. */
function holdOf(world: World, orderRef: string): TimeWindow {
  const windows = world.jobs.filter((job) => job.orderRef === orderRef).map((job) => job.window);
  return {
    start: windows.length ? Math.min(...windows.map((window) => window.start)) : -Infinity,
    end: windows.length ? Math.max(...windows.map((window) => window.end)) : Infinity,
  };
}

/** Another order that already has this unit during `window`. */
function holderOf(world: World, unitId: string, window: TimeWindow, excluding: string): string | undefined {
  const others = new Set(
    world.jobs
      .filter((job) => job.orderRef !== excluding && job.items.some((item) => item.unitId === unitId) && !(job.kind === "pickup" && isDone(job)))
      .map((job) => job.orderRef),
  );
  return [...others].sort().find((order) => overlaps(holdOf(world, order), window));
}

/** Spaces needed for a crew's deliveries still to be dropped off, as one load. */
function trailerLoad(world: World, crewId: string, extra: Job) {
  const jobs = routeOf(world, crewId).filter((job) => job.kind === "delivery" && !isDone(job) && job.id !== extra.id);
  jobs.push(extra);
  const trailer = vehicleById(world, crewById(world, crewId)?.trailerId);
  const size = (job: Job) => job.items.reduce((sum, item) => sum + (world.units.find((unit) => unit.id === item.unitId)?.size ?? 0), 0);
  return { used: jobs.reduce((sum, job) => sum + size(job), 0), limit: trailer?.capacity, trailer: trailer?.name ?? "The trailer" };
}

// MARK: Location

/** Location is recorded only on duty, off break, with the employee's own switch on and the business setting on. */
export function trackingAllowed(shift: Shift | undefined, settings: Settings): boolean {
  if (!shift) return false;
  return settings.trackingEnabled && onDuty(shift) && !onBreak(shift) && shift.trackingConsent;
}

const WORST_ACCURACY = 65;
/** Ignores jitter while parked and impossible jumps. */
function mileageStep(from: LocationFix, to: LocationFix): number {
  const meters = metersBetween(from.point, to.point);
  const seconds = (to.at - from.at) / 1000;
  if (!(meters >= 20 && seconds > 0 && meters / seconds <= 45)) return 0;
  return meters;
}

// MARK: Applying a change

/**
 * Applies one change and returns the new day. The input is never modified.
 * `id` is the event's Idempotency-Key and becomes the id of whatever the event
 * creates, so a repeat cannot create a second one. Throws RuleError when the
 * change is refused.
 */
export function applyEvent(input: World, event: DispatchEvent, id: string, actor: Employee): World {
  const world = structuredClone(input);
  if (isDispatchOnly(event.type) && !managesDispatch(actor)) throw forbidden("Only dispatch can do this.");

  const timeline = (job: Job, entryId: string, title: string) => {
    job.timeline.push({ id: entryId, title, at: event.at, actorName: actor.name });
  };

  const checkAccess = (job: Job) => {
    if (managesDispatch(actor)) return;
    const crew = crewById(world, job.crewId);
    if (!crew || !crew.memberIds.includes(actor.id)) throw forbidden("This job is not assigned to you.");
    const shift = shiftOf(world, actor.id);
    if (!shift || !onDuty(shift)) throw blocked("Clock in before working on a job.");
  };

  const changeJob = (change: (job: Job) => void, jobId: string | undefined = event.jobId) => {
    const job = jobId == null ? undefined : world.jobs.find((candidate) => candidate.id === jobId);
    if (!job) throw notFound("That job is no longer on your route.");
    checkAccess(job);
    change(job);
  };

  const changeItem = (unitId: string | undefined, title: (item: JobItem) => string, change: (item: JobItem, job: Job) => void) => {
    changeJob((job) => {
      const item = unitId == null ? undefined : job.items.find((candidate) => candidate.unitId === unitId);
      if (!item) throw notFound("That equipment is not on this job.");
      const before = JSON.stringify(item);
      change(item, job);
      if (JSON.stringify(item) !== before) timeline(job, id, title(item));
    });
  };

  const noteUnit = (unitId: string, text: string, change: (unit: EquipmentUnit) => void) => {
    const unit = world.units.find((candidate) => candidate.id === unitId);
    if (!unit) return;
    change(unit);
    const entry = `${id}:${unitId}`;
    if (!unit.history.some((line) => line.id === entry)) unit.history.push({ id: entry, at: event.at, text });
  };

  const logComms = (kind: CommsKind, job: Job) => {
    const entry = `${id}:${kind}`;
    if (job.timeline.some((line) => line.id === entry)) return;
    const title = world.settings.communicationsEnabled
      ? `${COMMS_LABELS[kind]} sent`
      : `${COMMS_LABELS[kind]} recorded (customer messages are off in testing, nothing sent)`;
    timeline(job, entry, title);
  };

  const recordComms = (kind: CommsKind, jobId: string) => {
    const entry = `${id}:${kind}`;
    if (world.contactLog.some((line) => line.id === entry)) return;
    world.contactLog.push({ id: entry, jobId, kind, at: event.at, actorName: actor.name, sent: world.settings.communicationsEnabled });
  };

  const crewVehicle = (job: Job) => {
    const crew = crewById(world, job.crewId);
    return crew?.trailerId ?? crew?.truckId;
  };

  const scannedUnit = () => {
    const unit = event.barcode == null
      ? undefined
      : unitByBarcode(world, event.barcode) ?? world.units.find((candidate) => same(candidate.id, event.unitId));
    if (!unit) throw notFound("That code is not Jumping Jax equipment.");
    return unit;
  };

  switch (event.type) {
    case "job.advance": {
      const target = event.status;
      if (target == null) throw blocked("No step was chosen.");
      const automatic: CommsKind[] = [];
      let touched: Job | undefined;
      changeJob((job) => {
        const steps = stepsFor(job.kind);
        const wanted = steps.indexOf(target);
        if (wanted < 0) throw blocked("That step does not belong to this job.");
        // Already there, for example from a crew mate's phone: nothing to do.
        if (stepIndex(job) >= wanted) return;
        if (wanted !== stepIndex(job) + 1) throw blocked(`Finish "${STATUS_LABELS[steps[stepIndex(job) + 1]]}" first.`);
        const missing = missingFor(target, job, crewById(world, job.crewId));
        if (missing.length) throw blocked(missing.join("\n"));
        job.status = target;
        if (target === "arrived") put(job, "arrivalDistance", event.distance);
        timeline(job, id, STATUS_LABELS[target]);
        if (target === "enRoute") automatic.push("onTheWay");
        if (target === "customerContacted") automatic.push("pickupReminder");
        if (job.kind === "delivery" && target === "completed") {
          automatic.push("deliveryConfirmation");
          job.documents.receiptId = `R-${job.orderRef}`;
        }
        if (job.customer.canContact) for (const kind of automatic) logComms(kind, job);
        touched = job;
      });
      const job = touched;
      if (!job) break;
      if (job.customer.canContact) for (const kind of automatic) recordComms(kind, job.id);

      // Trips: one drive to the customer, and for a pickup one drive back.
      const crewId = job.crewId;
      if (crewId != null) {
        const open = (label: string) => {
          if (world.trips.some((trip) => trip.id === id)) return;
          world.trips.push({ id, crewId, jobId: job.id, label, startedAt: event.at, meters: 0 });
        };
        const close = () => {
          for (const trip of world.trips) if (trip.jobId === job.id && trip.endedAt == null) trip.endedAt = event.at;
        };
        if (target === "enRoute") open(`To ${job.customer.name}`);
        else if (target === "arrived") close();
        else if (job.kind === "pickup" && target === "collected") open(`Back to the warehouse from ${job.customer.name}`);
        else if (job.kind === "pickup" && target === "returned") close();
      }

      if (job.kind === "delivery" && target === "completed") {
        for (const item of job.items) {
          if (item.missingAtLoad) continue;
          noteUnit(item.unitId, `Set up at ${job.customer.name} (${job.orderRef})`, (unit) => {
            unit.status = "onSite";
            delete unit.vehicleId;
          });
        }
      } else if (job.kind === "pickup" && target === "reconciled") {
        for (const item of job.items) {
          const status: UnitStatus = item.condition === "missing" ? "missing"
            : item.disposition === "cleaning" ? "cleaning" : item.disposition === "maintenance" ? "maintenance" : "available";
          noteUnit(item.unitId, `Returned to inventory: ${UNIT_STATUS_LABELS[status]}`, (unit) => {
            unit.status = status;
            delete unit.vehicleId;
            delete unit.orderRef;
          });
        }
      }
      break;
    }

    case "item.load": {
      const unit = scannedUnit();
      let vehicle: string | undefined;
      let loadedFor: Job | undefined;
      changeJob((job) => {
        if (job.kind !== "delivery") throw blocked("Loading belongs to a delivery.");
        const item = job.items.find((candidate) => candidate.unitId === unit.id);
        if (!item) throw blocked(`${unit.name} is not on this manifest. Do not load it.`);
        if (item.loaded) return;
        const free = unit.status === "allocated" || unit.status === "available";
        if (!free || !(unit.orderRef == null || unit.orderRef === job.orderRef)) {
          const order = unit.orderRef == null ? "" : ` for order ${unit.orderRef}`;
          throw conflict(`${unit.name} is already ${UNIT_STATUS_LABELS[unit.status].toLowerCase()}${order}. Tell dispatch.`);
        }
        item.loaded = true;
        item.missingAtLoad = false;
        timeline(job, id, `Loaded: ${unit.name}`);
        vehicle = crewVehicle(job);
        loadedFor = job;
      });
      if (!loadedFor) break;
      const order = loadedFor.orderRef;
      const name = vehicleById(world, vehicle)?.name ?? "the truck";
      noteUnit(unit.id, `Loaded onto ${name} for ${order}`, (target) => {
        target.status = "loaded";
        put(target, "vehicleId", vehicle);
        target.orderRef = order;
      });
      break;
    }

    case "item.loadMissing":
      changeItem(event.unitId, (item) => `Not loaded: ${item.name}`, (item, job) => {
        item.missingAtLoad = true;
        if (!job.exceptions.some((problem) => problem.kind === "missingEquipment" && problem.note.includes(item.name))) {
          job.exceptions.push({ id, kind: "missingEquipment", note: `${item.name} was not at the warehouse. ${event.note ?? ""}`, at: event.at, resolved: false });
        }
      });
      break;

    case "checklist.check":
      changeJob((job) => {
        const step = job.checklist.find((candidate) => same(candidate.id, event.checklistItemId));
        if (!step || event.checklistItemId == null) throw notFound("That checklist step is not on this job.");
        if (step.doneAt != null) return;
        step.doneAt = event.at;
        timeline(job, id, `Checked: ${step.title}`);
      });
      break;

    case "photo.add": {
      let attach: string | undefined;
      changeJob((job) => {
        const media = event.mediaId;
        const purpose = event.purpose;
        if (media == null || purpose == null) throw blocked("The photo is incomplete.");
        if (job.photos.some((photo) => photo.id === media)) return;
        const photo = { id: media, purpose, at: event.at } as Job["photos"][number];
        put(photo, "unitId", event.unitId);
        job.photos.push(photo);
        attach = purpose === "damage" ? media : undefined;
        timeline(job, id, `Photo added (${purpose})`);
      });
      // A damage photo also joins the open report for the same job and unit.
      if (attach != null) {
        const incident = world.incidents.find((report) => report.closedAt == null && same(report.jobId, event.jobId) && same(report.unitId, event.unitId));
        if (incident && !incident.photoIds.includes(attach)) incident.photoIds.push(attach);
      }
      break;
    }

    case "signature.capture":
      changeJob((job) => {
        const media = event.mediaId;
        const name = event.signerName == null ? "" : trimSpaces(event.signerName);
        if (media == null || !name) throw blocked("Enter the name of the person signing.");
        if (!reached(job, "arrived")) throw blocked("Signatures are taken at the customer's address.");
        if (job.signature?.mediaId === media) return;
        job.signature = { mediaId: media, signerName: name, at: event.at };
        timeline(job, id, `Signed by ${name}`);
      });
      break;

    case "exception.report":
      changeJob((job) => {
        const kind = event.exceptionKind;
        if (kind == null) throw blocked("Choose what went wrong.");
        if (job.exceptions.some((problem) => problem.id === id)) return;
        job.exceptions.push({ id, kind, note: event.note ?? "", at: event.at, resolved: false });
        timeline(job, id, `Problem reported: ${EXCEPTION_LABELS[kind]}`);
      });
      break;

    case "exception.resolve":
      if (!managesDispatch(actor)) throw forbidden("Only dispatch can close a problem.");
      changeJob((job) => {
        const problem = event.exceptionId == null ? undefined : job.exceptions.find((candidate) => candidate.id === event.exceptionId);
        if (!problem) throw notFound("That problem is not on this job.");
        problem.resolved = true;
      });
      break;

    case "item.inspect": {
      let damaged: { unit: string; name: string; job: string } | undefined;
      const label = event.condition == null ? "" : CONDITION_LABELS[event.condition];
      changeItem(event.unitId, (item) => `${item.name}: ${label}`, (item, job) => {
        const condition = event.condition;
        if (job.kind !== "pickup" || condition == null) throw blocked("Condition is recorded at pickup.");
        if (!reached(job, "arrived")) throw blocked("Inspect the equipment after arriving.");
        item.condition = condition;
        if (condition === "damaged") damaged = { unit: item.unitId, name: item.name, job: job.id };
        if (condition === "damaged" || condition === "missing") {
          const kind: ExceptionKind = condition === "damaged" ? "damage" : "missingEquipment";
          if (!job.exceptions.some((problem) => problem.kind === kind && problem.note.startsWith(item.name))) {
            job.exceptions.push({
              id, kind, note: `${item.name} ${CONDITION_LABELS[condition].toLowerCase()} at pickup. ${event.note ?? ""}`, at: event.at, resolved: false,
            });
          }
        }
      });
      const found = damaged;
      if (found && !world.incidents.some((report) => report.closedAt == null && report.unitId === found.unit && report.jobId === found.job)) {
        world.incidents.push({
          id, kind: "equipmentDamage", severity: "medium", jobId: found.job, unitId: found.unit,
          note: `${found.name} damaged at pickup. ${event.note ?? ""}`, photoIds: [], at: event.at,
          reporterId: actor.id, reporterName: actor.name,
        });
      }
      break;
    }

    case "item.collect": {
      const unit = scannedUnit();
      let vehicle: string | undefined;
      let changed = false;
      changeJob((job) => {
        if (job.kind !== "pickup") throw blocked("Collection belongs to a pickup.");
        const item = job.items.find((candidate) => candidate.unitId === unit.id);
        if (!item) throw blocked(`${unit.name} does not belong to this pickup.`);
        if (!reached(job, "inspected")) throw blocked("Inspect the equipment before loading it.");
        if (item.collected) return;
        item.collected = true;
        if (item.condition === "missing") item.condition = "ok";
        timeline(job, id, `Collected: ${unit.name}`);
        vehicle = crewVehicle(job);
        changed = true;
      });
      if (changed) {
        noteUnit(unit.id, "Collected from customer", (target) => {
          target.status = "collected";
          put(target, "vehicleId", vehicle);
        });
      }
      break;
    }

    case "item.dispose": {
      const label = event.disposition == null ? "" : DISPOSITION_LABELS[event.disposition];
      changeItem(event.unitId, (item) => `${item.name} → ${label}`, (item, job) => {
        const disposition = event.disposition;
        if (job.kind !== "pickup" || disposition == null) throw blocked("Choose ready, cleaning or maintenance.");
        if (!reached(job, "returned")) throw blocked("Return to the warehouse first.");
        item.disposition = disposition;
      });
      break;
    }

    case "shift.clockIn":
    case "shift.clockOut":
    case "shift.breakStart":
    case "shift.breakEnd":
    case "shift.consent":
    case "shift.safetyCheck": {
      let shift = shiftOf(world, actor.id);
      if (!shift) {
        // Someone working without a schedule entry still gets a time record.
        shift = { employeeId: actor.id, scheduled: { start: event.at, end: event.at + 8 * 3600 * 1000 }, breaks: [], trackingConsent: false };
        world.shifts.push(shift);
      }
      const track = world.tracks.find((candidate) => candidate.employeeId === actor.id);
      const lastBreak = shift.breaks[shift.breaks.length - 1];
      if (event.type === "shift.clockIn") {
        if (onDuty(shift)) break;
        if (shift.clockOut != null) throw blocked("This shift has ended. Ask dispatch to reopen it.");
        shift.clockIn = event.at;
      } else if (event.type === "shift.clockOut") {
        if (!onDuty(shift)) break;
        if (onBreak(shift)) lastBreak.end = event.at;
        shift.clockOut = event.at;
        // Off duty: the last known position is removed, not kept.
        if (track) delete track.last;
      } else if (event.type === "shift.breakStart") {
        if (!onDuty(shift)) throw blocked("Clock in first.");
        if (!onBreak(shift)) shift.breaks.push({ start: event.at });
      } else if (event.type === "shift.breakEnd") {
        if (onBreak(shift)) lastBreak.end = event.at;
      } else if (event.type === "shift.consent") {
        shift.trackingConsent = event.consent ?? false;
        if (!shift.trackingConsent && track) delete track.last;
      } else {
        if (!onDuty(shift)) throw blocked("Clock in first.");
        shift.safetyCheckAt = event.at;
      }
      break;
    }

    case "location.batch": {
      const shift = shiftOf(world, actor.id);
      if (!shift || !trackingAllowed(shift, world.settings)) {
        throw forbidden("Location is only recorded on duty, with tracking switched on.");
      }
      let track = world.tracks.find((candidate) => candidate.employeeId === actor.id);
      if (!track) {
        track = { employeeId: actor.id, meters: 0, fixCount: 0 };
        world.tracks.push(track);
      }
      const crewId = crewOf(world, actor.id)?.id;
      // Only points taken on duty count, even when they arrive later.
      const start = shift.clockIn ?? event.at;
      const fixes = [...(event.fixes ?? [])].sort((a, b) => a.at - b.at);
      for (const fix of fixes) {
        if (!(fix.at >= start && fix.accuracy <= WORST_ACCURACY)) continue;
        const last = track.last;
        if (last) {
          if (!(fix.at > last.at)) continue;
          const step = mileageStep(last, fix);
          track.meters += step;
          // A movement joins a trip only when all of it lies inside the trip:
          // it began after the crew set off and ended before they arrived.
          // This goes by when the points were taken, not when they were sent.
          // Only the first phone to report counts, so crew mates are not added together.
          if (step > 0 && crewId != null) {
            for (const trip of world.trips) {
              if (trip.crewId !== crewId || !(last.at >= trip.startedAt && fix.at <= (trip.endedAt ?? Infinity))) continue;
              if (trip.trackerId == null) trip.trackerId = actor.id;
              if (trip.trackerId === actor.id) trip.meters += step;
            }
          }
        }
        track.last = fix;
        track.fixCount += 1;
      }
      break;
    }

    case "comms.request": {
      const kind = event.commsKind;
      if (kind == null) throw blocked("Choose how to contact the customer.");
      changeJob((job) => {
        if (!job.customer.canContact) throw blocked("This customer asked not to be contacted.");
        logComms(kind, job);
      });
      recordComms(kind, event.jobId ?? "");
      break;
    }

    case "payment.linkRequest":
      changeJob((job) => {
        if (!(job.payment.balanceCents > 0)) throw blocked("Nothing is owed on this order.");
        if (job.payment.linkRequestedAt != null) return;
        job.payment.linkRequestedAt = event.at;
        timeline(job, id, world.settings.paymentLinksEnabled ? "Payment link sent" : "Payment link requested (links are off in testing, nothing sent)");
      });
      break;

    case "dispatch.assign": {
      const job = event.jobId == null ? undefined : world.jobs.find((candidate) => candidate.id === event.jobId);
      if (!job) throw notFound("That job does not exist.");
      if (event.crewId != null && !crewById(world, event.crewId)) throw notFound("That crew does not exist.");
      if (same(job.crewId, event.crewId)) break;
      if (isDone(job)) throw blocked("This job is finished.");
      if (reached(job, "loaded") && job.kind === "delivery" && !job.emergency && event.note !== "emergency") {
        throw blocked("The equipment is already on a truck. Use emergency reassignment.");
      }
      if (event.crewId != null && job.kind === "delivery" && event.force !== true && event.note !== "emergency") {
        const load = trailerLoad(world, event.crewId, job);
        if (load.limit != null && load.used > load.limit) {
          throw blocked(`${load.trailer} holds ${load.limit} and this would make ${load.used}. Choose another crew or override.`);
        }
      }
      put(job, "crewId", event.crewId);
      // The job itself is already on the new route here, with its old place.
      const places = event.crewId == null ? [] : routeOf(world, event.crewId).map((stop) => stop.sequence);
      job.sequence = (places.length ? Math.max(...places) : 0) + 1;
      timeline(job, id, `Assigned to ${crewById(world, event.crewId)?.name ?? "nobody"}`);
      break;
    }

    case "dispatch.allocate": {
      const job = event.jobId == null ? undefined : world.jobs.find((candidate) => candidate.id === event.jobId);
      if (!job) throw notFound("That job does not exist.");
      const unit = event.unitId == null ? undefined : world.units.find((candidate) => candidate.id === event.unitId);
      if (!unit) throw notFound("That equipment does not exist.");
      if (job.items.some((item) => item.unitId === unit.id)) break;
      if (unit.status !== "available" && unit.status !== "allocated") {
        throw conflict(`${unit.name} is ${UNIT_STATUS_LABELS[unit.status].toLowerCase()} and cannot be booked.`);
      }
      const clash = holderOf(world, unit.id, holdOf(world, job.orderRef), job.orderRef);
      if (clash != null) throw conflict(`${unit.name} is already booked for order ${clash} at that time.`);
      for (const other of world.jobs) {
        if (other.orderRef !== job.orderRef || other.items.some((item) => item.unitId === unit.id)) continue;
        other.items.push({ unitId: unit.id, name: unit.name, barcode: unit.barcode, loaded: false, missingAtLoad: false, collected: false, verified: false });
      }
      noteUnit(unit.id, `Booked for order ${job.orderRef}`, (target) => {
        if (target.status === "available") {
          target.status = "allocated";
          target.orderRef = job.orderRef;
        }
      });
      break;
    }

    case "dispatch.crewVehicles": {
      const crew = crewById(world, event.crewId);
      if (!crew) throw notFound("That crew does not exist.");
      for (const [wanted, kind] of [[event.truckId, "truck"], [event.trailerId, "trailer"]] as const) {
        if (wanted == null) continue;
        if (vehicleById(world, wanted)?.kind !== kind) throw notFound(`That ${kind} does not exist.`);
        const other = world.crews.find((candidate) => candidate.id !== crew.id && (candidate.truckId === wanted || candidate.trailerId === wanted));
        if (other) throw conflict(`${vehicleById(world, wanted)?.name ?? wanted} is already with ${other.name}.`);
      }
      put(crew, "truckId", event.truckId);
      put(crew, "trailerId", event.trailerId);
      break;
    }

    case "dispatch.optimize": {
      const crewId = event.crewId;
      if (crewId == null || !crewById(world, crewId)) throw notFound("That crew does not exist.");
      optimizeRoute(routeOf(world, crewId), world.depot, event.at).forEach((jobId, position) => {
        const job = world.jobs.find((candidate) => candidate.id === jobId);
        if (job) job.sequence = position + 1;
      });
      break;
    }

    case "dispatch.emergencyReassign": {
      // Moves every unfinished job from one crew to another, loaded or not.
      const to = event.crewId;
      const target = crewById(world, to);
      if (to == null || !target) throw notFound("Choose the crew taking over.");
      let moving: Job[];
      if (event.jobId != null) {
        const single = world.jobs.find((candidate) => candidate.id === event.jobId);
        if (!single) throw notFound("That job does not exist.");
        moving = [single];
      } else {
        if (event.note == null || !crewById(world, event.note)) throw notFound("Choose the crew handing over.");
        moving = routeOf(world, event.note);
      }
      const places = routeOf(world, to).map((stop) => stop.sequence);
      let next = (places.length ? Math.max(...places) : 0) + 1;
      for (const job of moving) {
        if (isDone(job) || job.crewId === to) continue;
        job.crewId = to;
        job.sequence = next;
        job.emergency = true;
        timeline(job, `${id}:${job.id}`, `Emergency handover to ${target.name}`);
        next += 1;
      }
      break;
    }

    case "dispatch.announce": {
      if (event.title == null || event.title === "") throw blocked("Give the announcement a title.");
      if (world.announcements.some((entry) => entry.id === id)) break;
      world.announcements.unshift({ id, title: event.title, body: event.note ?? "", at: event.at });
      break;
    }

    case "item.verify": {
      const code = event.barcode == null ? undefined : trimAll(event.barcode).toUpperCase();
      let unitId = event.unitId;
      if (code != null) {
        const unit = unitByBarcode(world, code);
        if (!unit) throw notFound("That code is not Jumping Jax equipment.");
        unitId = unit.id;
      }
      changeItem(unitId, (item) => `Verified on site: ${item.name}`, (item, job) => {
        if (job.kind !== "delivery" || !reached(job, "arrived")) throw blocked("Equipment is checked off after arriving.");
        if (!item.loaded) throw blocked(`${item.name} was never loaded for this delivery.`);
        item.verified = true;
      });
      break;
    }

    case "incident.report": {
      const kind = event.incidentKind;
      if (kind == null) throw blocked("Choose what happened.");
      const note = event.note == null ? "" : trimAll(event.note);
      if (!note) throw blocked("Describe what happened.");
      if (world.incidents.some((report) => report.id === id)) break;
      if (event.jobId != null) {
        const job = world.jobs.find((candidate) => candidate.id === event.jobId);
        if (!job) throw notFound("That job is no longer on your route.");
        if (!managesDispatch(actor) && crewById(world, job.crewId)?.memberIds.includes(actor.id) !== true) {
          throw forbidden("This job is not assigned to you.");
        }
        timeline(job, id, `Incident reported: ${INCIDENT_LABELS[kind]}`);
      }
      const incident = {
        id, kind, severity: event.severity ?? "medium", note, photoIds: event.mediaId == null ? [] : [event.mediaId],
        at: event.at, reporterId: actor.id, reporterName: actor.name,
      } as World["incidents"][number];
      put(incident, "jobId", event.jobId);
      put(incident, "unitId", event.unitId);
      world.incidents.push(incident);
      break;
    }

    case "incident.photo": {
      const incident = event.incidentId == null ? undefined : world.incidents.find((report) => report.id === event.incidentId);
      if (!incident || event.mediaId == null) throw notFound("That report does not exist.");
      const allowed = managesDispatch(actor) || incident.reporterId === actor.id
        || crewOf(world, actor.id)?.memberIds.includes(incident.reporterId) === true;
      if (!allowed) throw forbidden("This report is not yours.");
      if (!incident.photoIds.includes(event.mediaId)) incident.photoIds.push(event.mediaId);
      break;
    }

    case "incident.close": {
      if (!managesDispatch(actor)) throw forbidden("Only dispatch can close a report.");
      const incident = event.incidentId == null ? undefined : world.incidents.find((report) => report.id === event.incidentId);
      if (!incident) throw notFound("That report does not exist.");
      if (incident.closedAt != null) break;
      incident.closedAt = event.at;
      put(incident, "resolution", event.note);
      break;
    }

    case "training.complete": {
      const course = event.courseId == null ? undefined : world.courses.find((candidate) => candidate.id === event.courseId);
      if (!course) throw notFound("That training does not exist.");
      const employeeId = event.employeeId ?? actor.id;
      if (employeeId !== actor.id && !managesDispatch(actor)) throw forbidden("You can only record your own training.");
      if (!employeeById(world, employeeId)) throw notFound("That employee does not exist.");
      if (world.trainingRecords.some((record) => record.id === id)) break;
      world.trainingRecords.push({ id, employeeId, courseId: course.id, completedAt: event.at, recordedBy: actor.name });
      break;
    }

    case "dispatch.crewCreate": {
      const name = event.title == null ? "" : trimSpaces(event.title);
      if (!name) throw blocked("Give the crew a name.");
      if (world.crews.some((crew) => crew.id === "crew-" + id)) break;
      if (world.crews.some((crew) => crew.name.toLowerCase() === name.toLowerCase())) throw conflict(`There is already a crew called ${name}.`);
      world.crews.push({ id: "crew-" + id, name, memberIds: [] });
      break;
    }

    case "dispatch.crewMembers": {
      const crew = crewById(world, event.crewId);
      if (!crew) throw notFound("That crew does not exist.");
      const members = event.ids ?? [];
      for (const member of members) {
        if (employeeById(world, member)?.role !== "driver") throw notFound("Only drivers can be in a crew.");
      }
      // One crew per person: joining here leaves the other.
      for (const other of world.crews) {
        if (other !== crew) other.memberIds = other.memberIds.filter((member) => !members.includes(member));
      }
      crew.memberIds = [...members];
      break;
    }

    case "dispatch.shiftSet":
    case "dispatch.shiftReopen": {
      const employeeId = event.employeeId;
      if (employeeId == null || !employeeById(world, employeeId)) throw notFound("That employee does not exist.");
      const shift = shiftOf(world, employeeId);
      if (event.type === "dispatch.shiftReopen") {
        if (shift && shift.clockOut != null) delete shift.clockOut;
        break;
      }
      if (event.start == null || event.end == null || !(event.end > event.start)) throw blocked("The shift must end after it starts.");
      if (shift) shift.scheduled = { start: event.start, end: event.end };
      else world.shifts.push({ employeeId, scheduled: { start: event.start, end: event.end }, breaks: [], trackingConsent: false });
      break;
    }
  }
  return world;
}

// MARK: Reading a change from a request

const isText = (value: unknown): value is string => typeof value === "string";
const isNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const isPoint = (value: unknown): value is GeoPoint =>
  typeof value === "object" && value !== null && isNumber((value as GeoPoint).lat) && isNumber((value as GeoPoint).lon);
const isFix = (value: unknown): value is LocationFix =>
  typeof value === "object" && value !== null && isPoint((value as LocationFix).point)
  && isNumber((value as LocationFix).accuracy) && isNumber((value as LocationFix).at);
const oneOf = (list: readonly string[]) => (value: unknown) => isText(value) && list.includes(value);

const EVENT_FIELDS: Record<Exclude<keyof DispatchEvent, "type" | "at">, (value: unknown) => boolean> = {
  jobId: isText, unitId: isText, barcode: isText, checklistItemId: isText, mediaId: isText, signerName: isText,
  exceptionId: isText, crewId: isText, truckId: isText, trailerId: isText, title: isText, note: isText,
  incidentId: isText, courseId: isText, employeeId: isText,
  status: oneOf([...DELIVERY_STEPS, ...PICKUP_STEPS]), purpose: oneOf(PHOTO_PURPOSES), exceptionKind: oneOf(EXCEPTION_KINDS),
  condition: oneOf(CONDITIONS), disposition: oneOf(DISPOSITIONS), commsKind: oneOf(COMMS_KINDS),
  incidentKind: oneOf(INCIDENT_KINDS), severity: oneOf(SEVERITIES),
  consent: (value) => typeof value === "boolean", force: (value) => typeof value === "boolean",
  fixes: (value) => Array.isArray(value) && value.every(isFix),
  ids: (value) => Array.isArray(value) && value.every(isText),
  start: isNumber, end: isNumber, distance: isNumber,
};

/**
 * Reads an event from untrusted JSON. Returns null when it cannot be read, as
 * the phone's own decoder would refuse it. Unknown keys are ignored and a
 * null value means "not set".
 */
export function parseEvent(raw: unknown): DispatchEvent | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const source = raw as Record<string, unknown>;
  if (!oneOf(EVENT_TYPES)(source.type) || !isNumber(source.at)) return null;
  const event: Record<string, unknown> = { type: source.type, at: source.at };
  for (const [key, valid] of Object.entries(EVENT_FIELDS)) {
    const value = source[key];
    if (value === undefined || value === null) continue;
    if (!valid(value)) return null;
    event[key] = key === "fixes"
      ? (value as LocationFix[]).map((fix) => ({ point: { lat: fix.point.lat, lon: fix.point.lon }, accuracy: fix.accuracy, at: fix.at }))
      : value;
  }
  return event as DispatchEvent;
}
