import test from 'node:test';import assert from 'node:assert/strict';import {createHmac} from 'node:crypto';import fs from 'node:fs';
import {facilityAutomationAccess,finalizeFacilityBooking,reviewedFacilityTotalMatches} from './automatic-confirmation';
const key='synthetic-secret-only',token=createHmac('sha256',key).update('jumpingjax-receptionist-booking-submit-v1').digest('base64url'),id='11111111-1111-4111-8111-111111111111';
const request=(header?:string)=>new Request('https://example.test/api/facility/book',{headers:header===undefined?{}:{'x-jjx-receptionist-submit':header}});
test('public checkout unchanged, presented invalid credentials and disabled automation fail before any write',()=>{
 assert.deepEqual(facilityAutomationAccess(request(),{}),{automated:false});
 for(const header of ['', 'invalid',token+'x'])assert.equal(facilityAutomationAccess(request(header),{COMMAND_CENTER_JAX_TOKEN:key,RECEPTIONIST_FACILITY_AUTO_CONFIRM_ENABLED:'1'}).rejection?.status,401);
 assert.equal(facilityAutomationAccess(request(token),{COMMAND_CENTER_JAX_TOKEN:key}).rejection?.status,503);
 assert.equal(facilityAutomationAccess(request(token),{COMMAND_CENTER_JAX_TOKEN:key,RECEPTIONIST_FACILITY_AUTO_CONFIRM_ENABLED:'1'}).automated,true);
});
test('one confirmation calls the existing lifecycle flow and verifies persisted status; confirmed replay does not write',async()=>{
 let state='pending',calls=0;const input={bookingId:id,loadStatus:async()=>state,confirm:async()=>{calls++;state='confirmed';return new Response('ok');}};
 assert.equal((await finalizeFacilityBooking(input)).bookingStatus,'confirmed');assert.equal((await finalizeFacilityBooking(input)).bookingStatus,'confirmed');assert.equal(calls,1);
});
test('lost response is reconciled once without a second mutation or invented email delivery',async()=>{
 let state='pending',calls=0;const r=await finalizeFacilityBooking({bookingId:id,loadStatus:async()=>state,confirm:async()=>{calls++;state='confirmed';throw Error('lost');}});assert.equal(r.bookingStatus,'confirmed');assert.equal(r.confirmationSideEffectsVerified,null);assert.equal(calls,1);
});
test('pending, cancelled and unavailable states never become fictional confirmed bookings',async()=>{
 for(const state of ['pending','cancelled',null]){let calls=0;const r=await finalizeFacilityBooking({bookingId:id,loadStatus:async()=>state,confirm:async()=>{calls++;return new Response('failed',{status:500});}});assert.equal(r.automaticConfirmation,'requires_reconciliation');assert.equal(calls,state==='pending'?1:0);}
 assert.equal((await finalizeFacilityBooking({bookingId:'invalid',loadStatus:async()=>{throw Error('must not read');},confirm:async()=>{throw Error('must not mutate');}})).bookingStatus,'unverified');
});
test('route authenticates before mutation, preserves admission, and reuses existing lifecycle without returning signed tokens',()=>{
 const source=fs.readFileSync('src/app/api/facility/book/route.ts','utf8');assert.ok(source.indexOf('facilityAutomationAccess(req')<source.indexOf('await req.json()'));assert.match(source,/emergency_stop === false/);assert.match(source,/confirmFacilityBooking\(new Request/);assert.match(source,/if \(!await admitAutomation\(\)\) throw/);assert.doesNotMatch(source,/json\([^\n]*token/);
});

test('HTTP success alone never proves customer email or calendar delivery',async()=>{
 for(const [effects,expected] of [[null,null],[{calendar_status:'failed',decision_email_status:'sent'},false],[{calendar_status:'sent',decision_email_status:'sent'},true]] as const){let state='pending';const r=await finalizeFacilityBooking({bookingId:id,loadStatus:async()=>state,confirm:async()=>{state='confirmed';return new Response('No customer email sent');},loadSideEffects:async()=>effects});assert.equal(r.bookingStatus,'confirmed');assert.equal(r.confirmationSideEffectsVerified,expected);}
});

test('a purpose-only preview credential needs no production shared secret and malformed configuration never falls back',()=>{
 const scoped={RECEPTIONIST_BOOKING_SUBMIT_TOKEN:token};assert.equal(facilityAutomationAccess(request(token),scoped).rejection?.status,503);assert.equal(facilityAutomationAccess(request(token),{...scoped,RECEPTIONIST_FACILITY_AUTO_CONFIRM_ENABLED:'1'}).automated,true);assert.equal(facilityAutomationAccess(request(token),{COMMAND_CENTER_JAX_TOKEN:key,RECEPTIONIST_BOOKING_SUBMIT_TOKEN:'invalid',RECEPTIONIST_FACILITY_AUTO_CONFIRM_ENABLED:'1'}).rejection?.status,401);
});

test('automatic confirmation requires the exact reviewed server quote, including free parties',()=>{assert.equal(reviewedFacilityTotalMatches(0,0),true);assert.equal(reviewedFacilityTotalMatches(149.8,149.8),true);for(const reviewed of [undefined,null,'149.80',-1,NaN,Infinity,149.801,150])assert.equal(reviewedFacilityTotalMatches(reviewed,149.8),false);});
