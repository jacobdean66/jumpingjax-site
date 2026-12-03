import {loadBookingPaymentMap} from '@/lib/payments/store';
import {createFacilityLedgerHandler} from '@/lib/receptionist/facility-ledger';
import {createServiceRoleClient} from '@/lib/supabase/admin';

export const runtime='nodejs';
export const dynamic='force-dynamic';

/** Fail closed until a distinct website ledger key is provisioned. */
export async function POST(request:Request){
  const hex=process.env.RECEPTIONIST_LEDGER_HMAC_KEY;
  if(typeof hex!=='string'||!/^[a-f0-9]{64}$/.test(hex))
    return Response.json({error:'unavailable'},{status:503,headers:{'Cache-Control':'no-store'}});
  const handler=createFacilityLedgerHandler({key:Buffer.from(hex,'hex'),
    readBooking:async bookingId=>{
      const {data,error}=await createServiceRoleClient().from('facility_bookings')
        .select('id,status,party_kind,room,start_time,end_time').eq('id',bookingId).maybeSingle();
      if(error)throw new Error('Facility booking read unavailable');
      return data;
    },
    readEntries:async bookingId=>(await loadBookingPaymentMap('facility',[bookingId])).get(bookingId)??[]});
  return handler(request);
}
