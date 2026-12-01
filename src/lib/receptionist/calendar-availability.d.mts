export interface PartySlotInput {
  tenantId: string;
  date: string;
  kind: 'public' | 'private';
  roomId: 'room-10' | 'room-20';
  startMinutes: number;
  endMinutes: number;
}

export interface RentalHoldsInput {
  tenantId: string;
  slug: string;
  date: string;
}

export interface CalendarReceipt {
  status: string;
  reason?: string;
  availabilityVerified: boolean;
  bookingConfirmed: false;
  expiresAt?: string;
  observedAt?: number;
  source?: string;
}

export function createCalendarReadBridge(options: {
  fetchImpl?: typeof fetch;
  partySlotEvaluator: (input: Omit<PartySlotInput, 'tenantId'> & { rows: unknown[] }) => {
    validTemplate: boolean;
    available: boolean;
  };
  approvedRentalSlug: (slug: string) => Promise<boolean>;
  partyDateAllowed: (date: string) => boolean;
  rentalDateAllowed: (date: string) => boolean;
  clock?: () => number;
  origin?: string;
}): {
  partySlot(input: PartySlotInput): Promise<CalendarReceipt>;
  rentalHolds(input: RentalHoldsInput): Promise<CalendarReceipt>;
};
