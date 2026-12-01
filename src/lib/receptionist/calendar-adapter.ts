import { createCalendarReadBridge } from './calendar-availability.mjs';
import { evaluatePartySlot, partyDateAllowed, rentalDateAllowed, approvedRentalSlug } from './site-party-evaluator';

/** Read-only website calendar adapter; no raw booking IDs leave this boundary. */
export const receptionistCalendar = createCalendarReadBridge({
  partySlotEvaluator: evaluatePartySlot,
  approvedRentalSlug,
  partyDateAllowed,
  rentalDateAllowed,
});
