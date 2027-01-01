// Where the dispatch API would reach other systems. Each one is an interface
// with a disabled or synthetic implementation only: nothing in this folder
// calls an email, text, phone, payment or storage provider. A request is
// written down with sent=false and that is all that happens.

import { samplePdf } from "./synthetic";
import type { CommsKind, GeoPoint, Job, World } from "./types";

export class NotEnabledError extends Error {
  constructor(what: string) {
    super(`${what}: not enabled`);
    this.name = "NotEnabledError";
  }
}

export type IntegrationRequest = {
  /** Stable per event, so a repeat is written once. */
  id: string;
  kind: "communication" | "paymentLink";
  date: string;
  jobId: string;
  /** What was asked for. Never a phone number, an email address or card data. */
  detail: { commsKind?: CommsKind; orderRef?: string; balanceCents?: number; requestedBy: string };
  at: number;
  sent: false;
};
export type IntegrationRecorder = (request: IntegrationRequest) => Promise<void>;
export type IntegrationOutcome = { sent: false; reason: "disabled" };

/** Navigation needs nothing from the server beyond a stop's coordinates: the phone opens its own maps app. */
export interface NavigationAdapter {
  destination(job: Job): GeoPoint;
}
export const coordinateNavigation: NavigationAdapter = { destination: (job) => ({ ...job.customer.location }) };

export interface CustomerCommunicationsAdapter {
  /** True only for an adapter that really delivers messages. */
  readonly canSend: boolean;
  request(input: { id: string; date: string; jobId: string; commsKind: CommsKind; requestedBy: string; at: number }): Promise<IntegrationOutcome>;
}

export interface PaymentLinkAdapter {
  /** True only for an adapter that really creates links. */
  readonly canSend: boolean;
  request(input: { id: string; date: string; jobId: string; orderRef: string; balanceCents: number; requestedBy: string; at: number }): Promise<IntegrationOutcome>;
}

export interface DocumentsAdapter {
  /** The signed agreement for an order, as a PDF. */
  agreement(job: Job, world: World): Promise<{ contentType: "application/pdf"; bytes: Uint8Array }>;
}

/** Writes the request down and sends nothing. */
export class DisabledCustomerCommunications implements CustomerCommunicationsAdapter {
  readonly canSend = false;
  constructor(private readonly record: IntegrationRecorder) {}
  async request(input: Parameters<CustomerCommunicationsAdapter["request"]>[0]): Promise<IntegrationOutcome> {
    await this.record({
      id: input.id, kind: "communication", date: input.date, jobId: input.jobId,
      detail: { commsKind: input.commsKind, requestedBy: input.requestedBy }, at: input.at, sent: false,
    });
    return { sent: false, reason: "disabled" };
  }
}

/** Writes the request down and creates no link. */
export class DisabledPaymentLinks implements PaymentLinkAdapter {
  readonly canSend = false;
  constructor(private readonly record: IntegrationRecorder) {}
  async request(input: Parameters<PaymentLinkAdapter["request"]>[0]): Promise<IntegrationOutcome> {
    await this.record({
      id: input.id, kind: "paymentLink", date: input.date, jobId: input.jobId,
      detail: { orderRef: input.orderRef, balanceCents: input.balanceCents, requestedBy: input.requestedBy }, at: input.at, sent: false,
    });
    return { sent: false, reason: "disabled" };
  }
}

/** A generated sample page that says plainly it is not a real document. */
export const syntheticDocuments: DocumentsAdapter = {
  async agreement(job) {
    return {
      contentType: "application/pdf",
      bytes: samplePdf([
        "Jumping Jax rental agreement (DEMO, not a real document)",
        `Order ${job.orderRef}`,
        `Customer: ${job.customer.name}`,
        `Address: ${job.customer.address}`,
        `Equipment: ${job.items.map((item) => item.name).join(", ")}`,
        "Signed electronically. This sample stands in for the stored agreement.",
      ]),
    };
  },
};

/** Stored agreements for real orders. Not built. */
export const storedDocuments: DocumentsAdapter = {
  async agreement() {
    throw new NotEnabledError("Stored agreements");
  },
};

/** Where a day's starting state comes from. */
export interface DayDataSource {
  seed(input: { date: string; now: number; settings: World["settings"] }): Promise<World>;
}

/**
 * The day built from the website's real bookings. Not built: jobs would come
 * from booking_rental_items, crews from the planner's trailers and units from
 * rental stock. Until it is, choosing DISPATCH_API_DATA=bookings refuses every request.
 */
export const bookingsDayData: DayDataSource = {
  async seed() {
    throw new NotEnabledError("The bookings data source");
  },
};

/** Who may sign in, and as which employee of the day. */
export interface DispatchAccounts {
  verify(username: string, password: string): Promise<{ employeeId: string } | null>;
}

/** Individual staff logins for real data. Not built. */
export const bookingsAccounts: DispatchAccounts = {
  async verify() {
    throw new NotEnabledError("Staff sign-in for the bookings data source");
  },
};

/** What the comms and payment adapters must do after a change was saved. */
export function requestsFrom(before: World, after: World): {
  communications: Array<{ id: string; jobId: string; commsKind: CommsKind; requestedBy: string; at: number }>;
  paymentLinks: Array<{ id: string; jobId: string; orderRef: string; balanceCents: number; requestedBy: string; at: number }>;
} {
  const known = new Set(before.contactLog.map((entry) => entry.id));
  const communications = after.contactLog
    .filter((entry) => !known.has(entry.id))
    .map((entry) => ({ id: entry.id, jobId: entry.jobId, commsKind: entry.kind, requestedBy: entry.actorName, at: entry.at }));
  const paymentLinks = after.jobs.flatMap((job) => {
    const requestedAt = job.payment.linkRequestedAt;
    const earlier = before.jobs.find((candidate) => candidate.id === job.id)?.payment.linkRequestedAt;
    if (requestedAt == null || earlier != null) return [];
    const entry = [...job.timeline].reverse().find((line) => line.at === requestedAt && line.title.startsWith("Payment link"));
    return [{ id: `payment:${job.id}`, jobId: job.id, orderRef: job.orderRef, balanceCents: job.payment.balanceCents, requestedBy: entry?.actorName ?? "", at: requestedAt }];
  });
  return { communications, paymentLinks };
}
