// Run: node --test scripts/test-receptionist-booking-cost-guard.mjs
// Executes the real route with isolated in-memory dependencies; no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import crypto from 'node:crypto';
import ts from 'typescript';

const source=fs.readFileSync(new URL('../src/app/api/book/route.ts',import.meta.url),'utf8');
const shared='isolated-receptionist-cost-guard-fixture-secret';
const token=(purpose='jumpingjax-receptionist-booking-submit-v1',secret=shared)=>crypto.createHmac('sha256',secret).update(purpose).digest('base64url');
function fixture({secret=shared,preparedResponse,insertResult}={}){
 const calls={rate:0,prepare:0,insert:[],workflow:[],after:[],planner:[],agreement:0,emails:[]};
 const input={idempotencyKey:'fixture-stable-key',customerName:'Fixture Customer',email:'customer@example.invalid',phone:'8645550101',eventDateYmd:'2026-12-16',spanDays:1,total:100,eventAddress:'Fixture address',payment_method:'Cash'};
 const client={from(table){assert.equal(table,'bookings');return {select(){return this;},eq(){return this;},async single(){return {data:{customer_email:input.email,customer_name:input.customerName,event_date:input.eventDateYmd},error:null};}};}};
 const deps={
  'node:crypto':crypto,
  'next/server':{NextResponse:{json:(body,options)=>Response.json(body,options)},after:callback=>calls.after.push(callback)},
  '@/lib/rental-agreements/prepare-booking':{prepareRentalBooking:async body=>{calls.prepare++;assert.equal(body.idempotency_key,'fixture-stable-key');return preparedResponse??{input,lineItems:[],notes:''};}},
  '@/lib/rental-agreements/store':{loadAgreementTemplate:async()=>({version:1}),loadAgreementHistory:async()=>new Map(),customerAgreementPath:()=>'/fixture'},
  '@/lib/rental-agreements/snapshot':{buildRentalAgreementSnapshot:()=>({})},
  '@/lib/rental-agreements/types':{validSignerName:()=>true},
  '@/lib/rental-agreements/delivery':{prepareRentalAgreement:async()=>{calls.agreement++;},emailRentalAgreement:async()=>{throw Error('Unexpected signing email');}},
  '@/lib/rental-agreements/workflow':{normalizeAgreementEmail:value=>value.toLowerCase()},
  '@/lib/rental-agreements/security':{agreementToken:()=> 'fixture-token',hashToken:()=> 'fixture-hash',verifyPreviewToken:()=>true},
  '@/lib/waivers/tokens':{hmacIpAddress:()=>null},
  '@/lib/rentals/rental-pricing-text':{buildRentalListWithPrices:()=>'',formatDeliveryFeeLines:()=>[],formatEstimatedTotalLine:()=>''},
  '@/lib/rentals/rental-site-url':{rentalConfirmLink:()=> 'https://example.invalid/fixture',resolveRentalEmailSiteUrl:()=> 'https://example.invalid'},
  '@/lib/email/resend':{getFacilityOwnerEmails:()=> ['owner@example.invalid']},
  '@/lib/rate-limit':{rateLimit:()=>{calls.rate++;return null;}},
  '@/lib/supabase/booking-data':{insertPendingBooking:async value=>{calls.insert.push(value);return insertResult??{ok:true,id:'fixture-pending-booking'};}},
  '@/lib/supabase/admin':{createServiceRoleClient:()=>client},
  '@/lib/bookings/workflow-state':{initializeBookingWorkflow:async()=>{calls.workflow.push('initialized');},recordWorkflowOutcome:async value=>{calls.workflow.push(value);}},
  '@/lib/bookings/operational-alert':{sendBookingOperationalAlert:async()=>{throw Error('Unexpected operational alert');}},
  '@/lib/bookings/durable-email':{sendDurableBookingEmail:async value=>{calls.emails.push(value);return {error:null};}},
  '@/lib/admin/route-planner-agent':{runRoutePlannerAgent:async value=>{calls.planner.push(value);}},
 };
 const exports={};
 const script=new vm.Script(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText);
 script.runInNewContext({exports,require(name){assert.ok(Object.hasOwn(deps,name),'Unmocked dependency '+name);return deps[name];},process:{env:{COMMAND_CENTER_JAX_TOKEN:secret}},Buffer,Response,crypto,console:{log(){},error(){}}});
 return {calls,input,async post({header,body={idempotency_key:'fixture-stable-key',agreement_sign_later:true},raw,contentLength}={}){
  const headers={'Content-Type':'application/json'};if(header!==undefined)headers['x-jjx-receptionist-submit']=header;
  if(contentLength!==undefined)headers['Content-Length']=String(contentLength);
  return exports.POST(new Request('https://example.invalid/api/book',{method:'POST',headers,body:raw??JSON.stringify(body)}));
 }};
}

test('invalid presented credentials reject before parsing, rate limiting or any mutation',async()=>{
 for(const header of ['', 'invalid',token('jumpingjax-receptionist-browser-v1'),token(undefined,'wrong-secret'),token()+','+token(),'é'.repeat(43)]){
  const f=fixture();assert.equal((await f.post({header,raw:'not json'})).status,401);
  assert.equal(f.calls.rate,0);assert.equal(f.calls.prepare,0);assert.equal(f.calls.insert.length,0);assert.equal(f.calls.after.length,0);assert.equal(f.calls.emails.length,0);
 }
});
test('missing or rotated server secret rejects a presented credential without public fallback',async()=>{
 for(const secret of ['',undefined,'rotated-secret']){
  const f=fixture({secret:secret===undefined?null:secret});assert.equal((await f.post({header:token()})).status,401);assert.equal(f.calls.insert.length,0);
 }
});
test('authenticated pending request preserves validation, idempotency, signing link and normal notifications but schedules no planner',async()=>{
 const f=fixture();const response=await f.post({header:token()});assert.equal(response.status,200);
 assert.equal((await response.json()).id,'fixture-pending-booking');assert.equal(f.calls.prepare,1);assert.equal(f.calls.insert.length,1);
 assert.equal(f.calls.insert[0],f.input);assert.equal(f.calls.insert[0].idempotencyKey,'fixture-stable-key');assert.equal(f.calls.insert[0].status,undefined);
 assert.equal(f.calls.after.length,0);assert.equal(f.calls.planner.length,0);assert.equal(f.calls.agreement,1);assert.equal(f.calls.emails.length,2);
 assert.match(f.calls.emails[0].text,/waiting for confirmation/);assert.match(f.calls.emails[1].text,/manual review required/);
});
test('ordinary public signing-link requests still schedule their existing rental.created planner',async()=>{
 const f=fixture({secret:null});assert.equal((await f.post()).status,200);assert.equal(f.calls.after.length,1);
 await f.calls.after[0]();assert.equal(f.calls.planner.length,1);assert.equal(f.calls.planner[0].trigger,'rental.created');assert.equal(f.calls.agreement,1);
});
test('ordinary public signed checkout remains unchanged',async()=>{
 const f=fixture();assert.equal((await f.post({body:{idempotency_key:'fixture-stable-key',agreement_acknowledged:true,agreement_signer_name:'Fixture Customer',agreement_preview_token:'fixture'}})).status,200);
 assert.ok(f.calls.insert[0].agreement);assert.equal(f.calls.after.length,1);assert.equal(f.calls.agreement,0);
});
test('present valid header cannot be used for agent signing',async()=>{
 const f=fixture();assert.equal((await f.post({header:token(),body:{idempotency_key:'fixture-stable-key',agreement_sign_later:false}})).status,400);assert.equal(f.calls.prepare,0);assert.equal(f.calls.insert.length,0);
});
test('existing validator refusals and insertion conflicts stop before planning or notifications',async()=>{
 for(const status of [400,409,503]){
  const f=fixture({preparedResponse:Response.json({error:'Existing validator refused'},{status})});assert.equal((await f.post({header:token()})).status,status);assert.equal(f.calls.insert.length,0);assert.equal(f.calls.after.length,0);assert.equal(f.calls.emails.length,0);
 }
 const f=fixture({insertResult:{ok:false,code:'conflict',message:'Unavailable'}});assert.equal((await f.post({header:token()})).status,409);assert.equal(f.calls.after.length,0);assert.equal(f.calls.emails.length,0);
});
test('valid credentials do not bypass malformed or oversized body limits',async()=>{
 for(const raw of ['not json','null','[]']){const f=fixture();assert.equal((await f.post({header:token(),raw})).status,400);assert.equal(f.calls.insert.length,0);}
 const f=fixture();assert.equal((await f.post({header:token(),contentLength:65537})).status,413);assert.equal(f.calls.prepare,0);assert.equal(f.calls.insert.length,0);
});
