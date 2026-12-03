import {createHmac,timingSafeEqual} from 'node:crypto';
import type {BookingPaymentEntry} from '../payments/booking-payments';

const ID=/^[A-Za-z0-9._:-]{1,128}$/;
const NONCE=/^[a-f0-9]{32}$/;
const MAX_BODY=2048;
type Reader=(bookingId:string)=>Promise<BookingPaymentEntry[]>;
type BookingRow={id:string|number;status:string;party_kind:string;room:string;
  start_time:string;end_time:string};

function reply(status:number,body:object){return Response.json(body,{status,headers:{
  'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',
}});}

/** Fixed tenant, signed, read-only payment projection for Contabo's verifier. */
export function createFacilityLedgerHandler({key,readEntries,readBooking,clock=Date.now}:{
  key:Buffer;readEntries:Reader;readBooking:(bookingId:string)=>Promise<BookingRow|null>;clock?:()=>number;
}){
  if(!Buffer.isBuffer(key)||key.length!==32||typeof readEntries!=='function'||
    typeof readBooking!=='function'||typeof clock!=='function')
    throw new TypeError('Private facility ledger dependencies required');
  return async(request:Request):Promise<Response>=>{
    if(request.method!=='POST'||request.headers.get('content-type')!=='application/json'||
      request.headers.has('content-encoding'))return reply(403,{error:'unavailable'});
    let raw='';
    const reader=request.body?.getReader();
    if(!reader)return reply(400,{error:'unavailable'});
    try{
      while(true){const {done,value}=await reader.read();if(done)break;
        raw+=Buffer.from(value).toString('utf8');
        if(Buffer.byteLength(raw)>MAX_BODY){await reader.cancel();return reply(413,{error:'unavailable'});}}
    }catch{return reply(400,{error:'unavailable'});}
    let signed:{payload?:unknown;signature?:unknown};
    try{signed=JSON.parse(raw);}catch{return reply(400,{error:'unavailable'});}
    if(typeof signed?.payload!=='string'||typeof signed?.signature!=='string'||
      !/^[a-f0-9]{64}$/.test(signed.signature))return reply(403,{error:'unavailable'});
    const expected=createHmac('sha256',key).update(signed.payload).digest();
    if(!timingSafeEqual(expected,Buffer.from(signed.signature,'hex')))
      return reply(403,{error:'unavailable'});
    let grant:Record<string,unknown>;
    try{grant=JSON.parse(signed.payload);}catch{return reply(403,{error:'unavailable'});}
    const now=clock();
    if(Object.keys(grant).length!==6||grant.version!==1||grant.tenantId!=='jumping-jax'||
      grant.bookingKind!=='facility'||typeof grant.bookingId!=='string'||!ID.test(grant.bookingId)||
      typeof grant.nonce!=='string'||!NONCE.test(grant.nonce)||
      !Number.isSafeInteger(grant.expiresAt)||typeof grant.expiresAt!=='number'||
      grant.expiresAt<now||grant.expiresAt>now+15_000)
      return reply(403,{error:'unavailable'});
    let rows:BookingPaymentEntry[],booking:BookingRow|null;
    try{booking=await readBooking(grant.bookingId);rows=await readEntries(grant.bookingId);}
    catch{return reply(503,{error:'unavailable'});}
    const start=Date.parse(booking?.start_time??''),end=Date.parse(booking?.end_time??'');
    if(!booking||String(booking.id)!==grant.bookingId||
      !['pending','confirmed','cancelled','canceled','rejected'].includes(booking.status)||
      !['public','private'].includes(booking.party_kind)||
      !['room-10','room-20'].includes(booking.room)||
      !Number.isFinite(start)||!Number.isFinite(end)||start>=end)
      return reply(503,{error:'unavailable'});
    if(!Array.isArray(rows)||rows.length>100)return reply(503,{error:'unavailable'});
    const ids=new Set<string>();
    const entries=[];
    for(const row of rows){
      if(!ID.test(row?.id??'')||ids.has(row.id)||row.bookingKind!=='facility'||
        row.bookingId!==grant.bookingId||!['posted','needs_review','voided'].includes(row.status)||
        !Number.isSafeInteger(row.amountCents)||Math.abs(row.amountCents)>1_000_000||
        !['deposit','payment','balance','refund'].includes(row.paymentPurpose))
        return reply(503,{error:'unavailable'});
      ids.add(row.id);
      entries.push({id:row.id,bookingKind:'facility',bookingId:grant.bookingId,
        status:row.status==='voided'?'void':row.status,
        amountCents:row.amountCents,paymentPurpose:row.paymentPurpose});
    }
    return reply(200,{source:'website-booking-payment-ledger-v1',bookingKind:'facility',
      bookingId:grant.bookingId,observedAt:new Date(now).toISOString(),
      booking:{status:booking.status,partyKind:booking.party_kind,room:booking.room,
        startTime:booking.start_time,endTime:booking.end_time},entries});
  };
}
