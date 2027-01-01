// Shapes the Driver & Dispatch phone app and this server exchange.
// Every time is a number of milliseconds since 1970. An absent key means
// "none": optional values are left out of the JSON, never sent as null.

export type GeoPoint = { lat: number; lon: number };
export type TimeWindow = { start: number; end: number };

export type EmployeeRole = "owner" | "dispatcher" | "driver";
export type Employee = { id: string; name: string; role: EmployeeRole };

export type JobKind = "delivery" | "pickup";

export const DELIVERY_STEPS = [
  "assigned", "preparing", "loaded", "enRoute", "arrived", "setupStarted", "setupCompleted", "customerAccepted", "completed",
] as const;
export const PICKUP_STEPS = [
  "scheduled", "customerContacted", "enRoute", "arrived", "inspected", "collected", "returned", "reconciled",
] as const;
export type JobStatus = (typeof DELIVERY_STEPS)[number] | (typeof PICKUP_STEPS)[number];

export const CONDITIONS = ["ok", "dirty", "damaged", "missing"] as const;
export type Condition = (typeof CONDITIONS)[number];
export const DISPOSITIONS = ["ready", "cleaning", "maintenance"] as const;
export type Disposition = (typeof DISPOSITIONS)[number];
export const PHOTO_PURPOSES = ["delivery", "setup", "damage", "inspection"] as const;
export type PhotoPurpose = (typeof PHOTO_PURPOSES)[number];
export const EXCEPTION_KINDS = ["missingEquipment", "damage", "customerUnavailable", "accessProblem", "weather", "other"] as const;
export type ExceptionKind = (typeof EXCEPTION_KINDS)[number];
export const COMMS_KINDS = ["call", "text", "onTheWay", "etaUpdate", "deliveryConfirmation", "pickupReminder"] as const;
export type CommsKind = (typeof COMMS_KINDS)[number];
export const INCIDENT_KINDS = ["equipmentDamage", "propertyDamage", "vehicle", "injury", "nearMiss", "other"] as const;
export type IncidentKind = (typeof INCIDENT_KINDS)[number];
export const SEVERITIES = ["low", "medium", "high"] as const;
export type Severity = (typeof SEVERITIES)[number];

/** No phone number or email: calls and texts go through the business phone system. */
export type Customer = {
  name: string;
  address: string;
  location: GeoPoint;
  instructions?: string;
  canContact: boolean;
};

export type JobItem = {
  unitId: string;
  name: string;
  barcode: string;
  loaded: boolean;
  missingAtLoad: boolean;
  condition?: Condition;
  collected: boolean;
  disposition?: Disposition;
  verified: boolean;
};

export type ChecklistItem = { id: string; title: string; doneAt?: number };
export type PhotoRef = { id: string; purpose: PhotoPurpose; unitId?: string; at: number };
export type SignatureRef = { mediaId: string; signerName: string; at: number };
export type JobException = { id: string; kind: ExceptionKind; note: string; at: number; resolved: boolean };
export type PaymentStatus = "paid" | "partial" | "unpaid";
/** Read-only status. Card details never pass through this API. */
export type PaymentInfo = { status: PaymentStatus; balanceCents: number; linkRequestedAt?: number };
export type DocumentInfo = { agreementSigned: boolean; waiverVerified: boolean; receiptId?: string; agreementAvailable: boolean };
export type TimelineEntry = { id: string; title: string; at: number; actorName: string };

export type Job = {
  id: string;
  kind: JobKind;
  orderRef: string;
  customer: Customer;
  window: TimeWindow;
  status: JobStatus;
  crewId?: string;
  sequence: number;
  items: JobItem[];
  checklist: ChecklistItem[];
  photos: PhotoRef[];
  signature?: SignatureRef;
  payment: PaymentInfo;
  documents: DocumentInfo;
  exceptions: JobException[];
  timeline: TimelineEntry[];
  emergency: boolean;
  arrivalDistance?: number;
};

export type UnitStatus = "available" | "allocated" | "loaded" | "onSite" | "collected" | "cleaning" | "maintenance" | "missing";
export type UnitHistoryEntry = { id: string; at: number; text: string };
export type EquipmentUnit = {
  id: string;
  barcode: string;
  name: string;
  category: string;
  status: UnitStatus;
  orderRef?: string;
  vehicleId?: string;
  history: UnitHistoryEntry[];
  size: number;
};

export type VehicleKind = "truck" | "trailer";
export type Vehicle = { id: string; name: string; kind: VehicleKind; capacity?: number };
export type Crew = { id: string; name: string; memberIds: string[]; truckId?: string; trailerId?: string };
export type WorkBreak = { start: number; end?: number };
export type Shift = {
  employeeId: string;
  scheduled: TimeWindow;
  clockIn?: number;
  clockOut?: number;
  breaks: WorkBreak[];
  trackingConsent: boolean;
  safetyCheckAt?: number;
};
export type LocationFix = { point: GeoPoint; accuracy: number; at: number };
export type Track = { employeeId: string; last?: LocationFix; meters: number; fixCount: number };
export type Trip = {
  id: string;
  crewId: string;
  jobId: string;
  label: string;
  startedAt: number;
  endedAt?: number;
  meters: number;
  trackerId?: string;
};
export type TrainingCourse = { id: string; title: string; required: boolean; validDays?: number };
export type TrainingRecord = { id: string; employeeId: string; courseId: string; completedAt: number; recordedBy: string };
export type Incident = {
  id: string;
  kind: IncidentKind;
  severity: Severity;
  jobId?: string;
  unitId?: string;
  note: string;
  photoIds: string[];
  at: number;
  reporterId: string;
  reporterName: string;
  closedAt?: number;
  resolution?: string;
};
export type Announcement = { id: string; title: string; body: string; at: number };
export type ContactEntry = { id: string; jobId: string; kind: CommsKind; at: number; actorName: string; sent: boolean };
export type Settings = {
  simulated: boolean;
  communicationsEnabled: boolean;
  paymentLinksEnabled: boolean;
  trackingEnabled: boolean;
};

/** Everything one person may see for one working day. */
export type World = {
  date: string;
  generatedAt: number;
  viewerId?: string;
  settings: Settings;
  depot: GeoPoint;
  jobs: Job[];
  units: EquipmentUnit[];
  crews: Crew[];
  vehicles: Vehicle[];
  employees: Employee[];
  shifts: Shift[];
  tracks: Track[];
  announcements: Announcement[];
  contactLog: ContactEntry[];
  trips: Trip[];
  courses: TrainingCourse[];
  trainingRecords: TrainingRecord[];
  incidents: Incident[];
};

export const EVENT_TYPES = [
  "job.advance", "item.load", "item.loadMissing", "checklist.check", "photo.add", "signature.capture",
  "exception.report", "exception.resolve", "item.inspect", "item.collect", "item.dispose",
  "shift.clockIn", "shift.clockOut", "shift.breakStart", "shift.breakEnd", "shift.consent", "shift.safetyCheck",
  "location.batch", "comms.request", "payment.linkRequest",
  "dispatch.assign", "dispatch.allocate", "dispatch.crewVehicles", "dispatch.optimize", "dispatch.emergencyReassign",
  "dispatch.announce", "item.verify", "incident.report", "incident.photo", "incident.close", "training.complete",
  "dispatch.crewMembers", "dispatch.crewCreate", "dispatch.shiftSet", "dispatch.shiftReopen",
] as const;
export type EventType = (typeof EVENT_TYPES)[number];

/** A change. Only the fields its type uses are set. */
export type DispatchEvent = {
  type: EventType;
  /** When it happened on the device, which can be long before it is sent. */
  at: number;
  jobId?: string;
  status?: JobStatus;
  unitId?: string;
  barcode?: string;
  checklistItemId?: string;
  mediaId?: string;
  purpose?: PhotoPurpose;
  signerName?: string;
  exceptionKind?: ExceptionKind;
  exceptionId?: string;
  condition?: Condition;
  disposition?: Disposition;
  commsKind?: CommsKind;
  consent?: boolean;
  fixes?: LocationFix[];
  crewId?: string;
  truckId?: string;
  trailerId?: string;
  title?: string;
  note?: string;
  incidentKind?: IncidentKind;
  severity?: Severity;
  incidentId?: string;
  courseId?: string;
  employeeId?: string;
  ids?: string[];
  start?: number;
  end?: number;
  /** Meters from the stop, measured by the phone, sent with "arrived". */
  distance?: number;
  /** Dispatch accepts going over trailer capacity. */
  force?: boolean;
};
