import test from 'node:test';import assert from 'node:assert/strict';import {createHmac} from 'node:crypto';import {NextRequest} from 'next/server';import {POST} from '../../app/api/facility/book/route';import {DEFAULT_FACILITY_PRICING,priceFacilityPartyWithConfig} from '../facility-parties/pricing';
const id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',shared='synthetic-internal-automation-secret',token=createHmac('sha256',shared).update('jumpingjax-receptionist-booking-submit-v1').digest('base64url');
test('actual facility route authenticates, creates, confirms and reports saved workflow failures without external customer traffic',async context=>{
 const names=['COMMAND_CENTER_JAX_TOKEN','RECEPTIONIST_FACILITY_AUTO_CONFIRM_ENABLED','NEXT_PUBLIC_SUPABASE_URL','SUPABASE_SERVICE_ROLE_KEY','APPROVAL_TOKEN_SECRET','GOOGLE_CLIENT_ID','GOOGLE_CLIENT_SECRET','GOOGLE_REFRESH_TOKEN','RESEND_API_KEY'] as const;
 const previous=Object.fromEntries(names.map(name=>[name,process.env[name]]));for(const name of names)delete process.env[name];
 Object.assign(process.env,{COMMAND_CENTER_JAX_TOKEN:shared,RECEPTIONIST_FACILITY_AUTO_CONFIRM_ENABLED:'1',NEXT_PUBLIC_SUPABASE_URL:'https://synthetic-automation.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'synthetic-only',APPROVAL_TOKEN_SECRET:'synthetic-confirmation-signing-secret-over-thirty-two-characters'});
 let mode='normal',admissions=0,creates=0,confirmations=0,reads=0,state:string|null=null,saved:Record<string,unknown>={},effects={calendar_status:'pending',decision_email_status:'pending'};const notifications:string[]=[],forbidden:string[]=[];
 context.mock.method(console,'error',()=>{});
 context.mock.method(globalThis,'fetch',async(source:string|Request,init?:RequestInit)=>{
  const req=new Request(source,init),url=new URL(req.url);reads++;
  if(url.hostname!=='synthetic-automation.supabase.co'){forbidden.push(url.hostname);throw Error('External traffic forbidden');}
  if(url.pathname.endsWith('public-settings.json'))return Response.json({});
  if(url.pathname==='/rest/v1/admin_staff_users')return Response.json({id:'owner',role:'owner',is_active:mode!=='inactive'});
  if(url.pathname==='/rest/v1/agent_manager_settings'){admissions++;return Response.json({emergency_stop:mode==='stop-after-save'&&admissions>1});}
  if(url.pathname==='/rest/v1/rpc/create_facility_booking_atomic'){creates++;saved=(await req.json()).p_booking;state='pending';return Response.json(id);}
  if(url.pathname==='/rest/v1/facility_bookings'){
   if(req.method==='GET')return url.searchParams.get('select')==='status'?Response.json({status:state}):Response.json([]);
   const update=await req.json();if(update.status){assert.equal(update.status,'confirmed');assert.equal(url.searchParams.get('id'),'eq.'+id);assert.equal(url.searchParams.get('status'),'eq.pending');confirmations++;state=update.status;return Response.json({...saved,id,status:state});}return new Response(null,{status:204});
  }
  if(url.pathname==='/rest/v1/booking_integration_workflows')return req.method==='GET'?Response.json(effects):new Response(null,{status:204});
  if(url.pathname==='/rest/v1/rpc/record_booking_workflow_outcome'){const body=await req.json();if(body.p_step==='calendar')effects.calendar_status=body.p_outcome;if(body.p_step==='decision_email')effects.decision_email_status=body.p_outcome;return new Response(null,{status:204});}
  if(url.pathname==='/rest/v1/booking_notification_outbox'){if(req.method==='POST')notifications.push((await req.json()).purpose);return req.method==='GET'?Response.json({status:'sent'}):new Response(null,{status:204});}
  throw Error('Unexpected fixture request '+url.pathname);
 });
 const reviewedTotal=priceFacilityPartyWithConfig({partyKind:'public',roomId:'room-10',date:'2027-01-09',durationMinutes:90,addonSubtotal:0},DEFAULT_FACILITY_PRICING).total;
 const invoke=(key:string,header=token,total:unknown=reviewedTotal)=>POST(new NextRequest('https://example.test/api/facility/book',{method:'POST',headers:{'content-type':'application/json','x-forwarded-for':'automatic-test-'+key,'x-jjx-receptionist-submit':header},body:JSON.stringify({party_kind:'public',room:'room-10',booking_date:'2027-01-09',start_minutes:600,end_minutes:690,customer_name:'Test Customer',email:'customer@example.invalid',phone:'2025550101',idempotency_key:key,total})}));
 try{
  let r=await invoke('invalid','invalid');assert.equal(r.status,401);assert.equal(reads,0);
  delete process.env.RECEPTIONIST_FACILITY_AUTO_CONFIRM_ENABLED;r=await invoke('disabled');assert.equal(r.status,503);assert.equal(reads,0);process.env.RECEPTIONIST_FACILITY_AUTO_CONFIRM_ENABLED='1';
  mode='inactive';r=await invoke('inactive');assert.equal(r.status,503);assert.equal(creates,0);assert.equal(confirmations,0);
  mode='normal';admissions=0;r=await invoke('changed-quote',token,1);assert.equal(r.status,409);assert.equal((await r.json()).code,'quote_refresh_required');assert.equal(creates,0);admissions=0;r=await invoke('normal');const body=await r.json();assert.equal(r.status,200,JSON.stringify(body));assert.equal(body.id,id);assert.equal(body.bookingStatus,'confirmed');assert.equal(body.automaticConfirmation,'confirmed');assert.equal(body.confirmationSideEffectsVerified,false,'missing calendar credentials cannot become a successful calendar claim');assert.equal(creates,1);assert.equal(confirmations,1);assert.equal(effects.calendar_status,'failed');assert.equal(effects.decision_email_status,'sent');assert.ok(notifications.includes('decision_confirm'));assert.doesNotMatch(JSON.stringify(body),/token|secret|Cookie/);
  mode='stop-after-save';admissions=0;effects={calendar_status:'pending',decision_email_status:'pending'};r=await invoke('stop-after-save');const stopped=await r.json();assert.equal(r.status,200);assert.equal(stopped.bookingStatus,'pending');assert.equal(stopped.automaticConfirmation,'requires_reconciliation');assert.equal(creates,2);assert.equal(confirmations,1,'emergency stop after saving must prevent confirmation');assert.deepEqual(forbidden,[]);
 }finally{for(const name of names){if(previous[name]===undefined)delete process.env[name];else process.env[name]=previous[name];}}
});
