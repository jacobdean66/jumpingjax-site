import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {createFacilityLedgerHandler} from './facility-ledger.ts';

const now=Date.parse('2026-12-03T14:00:00Z');
const key=Buffer.alloc(32,7);
const bookingId='facility-123';
const booking={id:bookingId,status:'pending',party_kind:'public',room:'room-10',
  start_time:'2026-12-05T15:00:00.000Z',end_time:'2026-12-05T16:30:00.000Z',
  customer_name:'private customer',email:'private@example.com'};
const payment={id:'payment-1',bookingKind:'facility',bookingId,entryType:'facility_deposit',
  paymentMethod:'card',amountCents:5000,processingFeeCents:150,processorReference:'private',
  idempotencyKey:null,recordedBy:'private',receiptEmail:'private@example.com',receiptRequestedAt:null,
  receiptEmailSentAt:null,receiptErrorClass:null,createdAt:new Date(now).toISOString(),
  paidAt:new Date(now).toISOString(),payerName:'private',payerEmail:'private@example.com',
  status:'posted',paymentPurpose:'deposit',providerTransactionId:'private',source:'admin',notes:'private'};
const signed=(fields:Record<string,unknown>={})=>{
  const payload=JSON.stringify({version:1,tenantId:'jumping-jax',bookingKind:'facility',bookingId,
    expiresAt:now+15_000,nonce:'a'.repeat(32),...fields});
  return new Request('https://jumpingjaxllc.com/api/internal/receptionist/facility-ledger',{
    method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify({payload,signature:createHmac('sha256',key).update(payload).digest('hex')})});
};

test('signed read projects only current facility payment evidence',async()=>{
  let reads=0;
  const handler=createFacilityLedgerHandler({key,clock:()=>now,
    readBooking:async id=>{assert.equal(id,bookingId);return booking;},
    readEntries:async id=>{reads++;assert.equal(id,bookingId);return [payment];}});
  const response=await handler(signed());
  assert.equal(response.status,200);assert.equal(reads,1);
  const receipt=await response.json();
  assert.equal(receipt.source,'website-booking-payment-ledger-v1');
  assert.equal(receipt.entries[0].amountCents,5000);
  assert.equal(receipt.entries[0].paymentPurpose,'deposit');
  assert.equal(receipt.entries[0].status,'posted');
  assert.deepEqual(receipt.booking,{status:'pending',partyKind:'public',room:'room-10',
    startTime:booking.start_time,endTime:booking.end_time});
  assert.equal(JSON.stringify(receipt).includes('private'),false);
});

test('invalid signature, tenant, expiry and malformed payment never read or reveal ledger',async()=>{
  let reads=0;
  const handler=createFacilityLedgerHandler({key,clock:()=>now,readBooking:async()=>booking,
    readEntries:async()=>{reads++;return [payment];}});
  for(const request of [signed({tenantId:'other'}),signed({expiresAt:now-1}),
    new Request('https://jumpingjaxllc.com/api/internal/receptionist/facility-ledger',{
      method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({payload:'{}',signature:'0'.repeat(64)})})]){
    assert.notEqual((await handler(request)).status,200);
  }
  assert.equal(reads,0);
  const bad=createFacilityLedgerHandler({key,clock:()=>now,readBooking:async()=>booking,
    readEntries:async()=>[{...payment,bookingId:'other'}]});
  assert.notEqual((await bad(signed())).status,200);
  const wrongBooking=createFacilityLedgerHandler({key,clock:()=>now,
    readBooking:async()=>({...booking,id:'other'}),readEntries:async()=>[payment]});
  assert.notEqual((await wrongBooking(signed())).status,200);
});
