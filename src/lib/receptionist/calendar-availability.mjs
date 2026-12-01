const ORIGIN='https://jumpingjaxllc.com';
const YMD=/^\d{4}-\d{2}-\d{2}$/;
const SLUG=/^[a-z0-9][a-z0-9-]{0,99}$/;
const ID=/^[A-Za-z0-9_-]{1,128}$/;
const MAX_BYTES=32_768;

function canonicalDate(value){
  if(typeof value!=='string'||!YMD.test(value))return false;
  const [year,month,day]=value.split('-').map(Number);
  return month>=1&&month<=12&&day>=1&&day<=new Date(Date.UTC(year,month,0)).getUTCDate();
}
function reject(reason){return {status:'unverified',reason,availabilityVerified:false,bookingConfirmed:false};}
function allowed(check,date){try{return check(date)===true;}catch{return false;}}

async function getJson(fetchImpl,url){
  const response=await fetchImpl(url,{method:'GET',redirect:'error',headers:{Accept:'application/json'},
    signal:AbortSignal.timeout(2500)});
  if(!response.ok||!/^application\/json\b/i.test(response.headers.get('content-type')??''))
    throw new Error('Calendar source unavailable');
  let bytes=0;const chunks=[];
  for await(const chunk of response.body){
    bytes+=chunk.length;if(bytes>MAX_BYTES)throw new Error('Calendar response too large');
    chunks.push(Buffer.from(chunk));
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

/** Read-only public calendar bridge. Callbacks come from the website's canonical catalog and party slot rules. */
export function createCalendarReadBridge({fetchImpl=fetch,partySlotEvaluator,approvedRentalSlug,
  partyDateAllowed,rentalDateAllowed,clock=Date.now,origin=ORIGIN}={}){
  if(typeof fetchImpl!=='function'||typeof partySlotEvaluator!=='function'||
     typeof approvedRentalSlug!=='function'||typeof partyDateAllowed!=='function'||
     typeof rentalDateAllowed!=='function'||
     typeof clock!=='function'||origin!==ORIGIN)
    throw new TypeError('Canonical website calendar dependencies required');
  const envelope=(status,source,observedAt,extra={})=>({status,source,observedAt,
    expiresAt:new Date(observedAt+30_000).toISOString(),bookingConfirmed:false,...extra});
  return {
    async partySlot({tenantId,date,kind,roomId,startMinutes,endMinutes}={}){
      if(tenantId!=='jumping-jax')throw new Error('Tenant scope rejected');
      if(!canonicalDate(date)||!allowed(partyDateAllowed,date)||!['public','private'].includes(kind)||
         !['room-10','room-20'].includes(roomId)||!Number.isInteger(startMinutes)||
         !Number.isInteger(endMinutes)||startMinutes<0||endMinutes>1440||endMinutes<=startMinutes)
        return reject('invalid-party-slot');
      const source=`${origin}/api/facility/unavailable?date=${encodeURIComponent(date)}`;
      try{
        // Never set partyKind: a private booking can block a public party and vice versa.
        const rows=await getJson(fetchImpl,source);
        if(!Array.isArray(rows)||rows.length>500||rows.some(row=>
          !row||!ID.test(row.id??'')||!['public','private'].includes(row.party_kind)||
          !['room-10','room-20',null].includes(row.room)||
          !['pending','confirmed'].includes(row.status)||
          !Number.isFinite(Date.parse(row.start_time))||!Number.isFinite(Date.parse(row.end_time))))
          return reject('invalid-party-evidence');
        const decision=partySlotEvaluator({date,kind,roomId,startMinutes,endMinutes,rows});
        if(decision?.validTemplate!==true)return reject('invalid-party-template');
        if(typeof decision.available!=='boolean')return reject('invalid-party-decision');
        const observedAt=clock();
        return envelope(decision.available?'open-for-request':'unavailable',source,observedAt,
          {availabilityVerified:true,kind:'facility-party-slot',date,partyKind:kind,
            roomId,startMinutes,endMinutes,sourceVersion:'website-facility-availability-v1'});
      }catch{return reject('party-calendar-unavailable');}
    },
    async rentalHolds({tenantId,slug,date}={}){
      if(tenantId!=='jumping-jax')throw new Error('Tenant scope rejected');
      if(!SLUG.test(slug??'')||!canonicalDate(date)||!allowed(rentalDateAllowed,date))
        return reject('invalid-rental-or-date');
      try{if(!await approvedRentalSlug(slug))return reject('unapproved-rental');}
      catch{return reject('rental-catalog-unavailable');}
      const source=`${origin}/api/unavailable-dates?rental_item=${encodeURIComponent(slug)}&months_ahead=6`;
      try{
        const result=await getJson(fetchImpl,source);
        if(result?.error!==null||!Array.isArray(result.ymds)||result.ymds.length>1000||
           result.ymds.some(value=>!canonicalDate(value)))return reject('invalid-rental-evidence');
        const held=result.ymds.includes(date),observedAt=clock();
        return envelope(held?'held-unavailable':'no-hold-found',source,observedAt,
          {availabilityVerified:false,holdChecked:true,stockVerified:false,deliveryVerified:false,
            finalPriceVerified:false,kind:'rental-booking-holds',slug,date,
            sourceVersion:'website-rental-holds-v1'});
      }catch{return reject('rental-calendar-unavailable');}
    },
  };
}
