import {toFacilityPartyBookingBlocks,evaluateCustomerFacingFacilitySlot}
  from '@/lib/facility-parties/availability-source';
import {isFacilityBookingYmdWithinHorizon,facilityTodayYmd}
  from '@/lib/facility-parties/booking-horizon';
import {windowEndYmd}
  from '@/lib/bookings/unavailableDates';
import {getWebsiteRentalBySlug}
  from '@/lib/rentals/public-catalog';

/** Use the website's canonical slot rules; do not reimplement them in the telephone service. */
export function evaluatePartySlot(input:{date:string;kind:'public'|'private';roomId:'room-10'|'room-20';
  startMinutes:number;endMinutes:number;rows:unknown[]}){
  const blocks=toFacilityPartyBookingBlocks(input.rows as Parameters<typeof toFacilityPartyBookingBlocks>[0]);
  return evaluateCustomerFacingFacilitySlot({query:{date:input.date,kind:input.kind,
    roomId:input.roomId,startMinutes:input.startMinutes,endMinutes:input.endMinutes},blocks});
}

export const partyDateAllowed=(date:string)=>isFacilityBookingYmdWithinHorizon(date);
export const rentalDateAllowed=(date:string)=>date>=facilityTodayYmd()&&date<=windowEndYmd(6);
export const approvedRentalSlug=async(slug:string)=>Boolean(await getWebsiteRentalBySlug(slug));
