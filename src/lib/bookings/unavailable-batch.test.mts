import assert from 'node:assert/strict';import test from 'node:test';
import {readBatchRentalHolds,parseBatchRentalRequest} from './unavailable-batch';
import {RENTAL_INVENTORY_BLOCKING_STATUSES} from './rental-lifecycle';
const now=Date.parse('2026-12-03T18:00:00Z'),date='2026-12-05';
const window={start:'2026-12-03',end:'2027-06-02'};
function fixture(rows:unknown[]=[]){let queries=0;let catalogReads=0;const loads:unknown[]=[];return {
 loadRows:async(input:unknown):Promise<unknown>=>{queries++;loads.push(input);return {rows,count:rows.length};},loadApprovedSlugs:async()=>{catalogReads++;return ['slide-a','slide-b','slide-c'];},
 clock:()=>now,get queries(){return queries},get catalogReads(){return catalogReads},loads};}
test('one bounded read checks primary and secondary cart holds with canonical spans',async()=>{
 const f=fixture([{event_date:'2026-12-04',span_days:2,status:'approved',rental_item:'slide-a',booking_rental_items:[{rental_item:'slide-b'}]},
 {event_date:'2026-12-05',span_days:1,status:'blocked',rental_item:'slide-c',booking_rental_items:[]}]);
 const r=await readBatchRentalHolds({slugs:['slide-a','slide-b','slide-c'],date,window},f);
 assert.equal(f.queries,1);assert.equal(f.catalogReads,1);assert.equal(r.tenantId,'jumping-jax');assert.equal(r.source,'website-rental-holds-batch-v1');
 assert.deepEqual(r.items.map(i=>[i.slug,i.held]),[['slide-a',true],['slide-b',true],['slide-c',true]]);
 assert.equal(r.observedAt,new Date(now).toISOString());assert.equal(r.expiresAt,new Date(now+30000).toISOString());
 assert.deepEqual(f.loads,[{from:'2026-11-06',to:date,statuses:RENTAL_INVENTORY_BLOCKING_STATUSES,limit:501}]);
 assert.doesNotMatch(JSON.stringify(r),/customer|booking_id|email|address/);
});
test('no holds remains distinct from an error and results include every requested slug',async()=>{
 const f=fixture([{event_date:'2026-12-04',span_days:1,status:'pending',rental_item:'slide-a',booking_rental_items:[]}]);
 const r=await readBatchRentalHolds({slugs:['slide-a','slide-b'],date,window},f);assert.equal(r.error,null);assert.deepEqual(r.items.map(i=>i.held),[false,false]);
});
test('canonical thirty-day span includes its last day without using composite fourteen-day clamp',async()=>{
 const f=fixture([{event_date:'2026-11-06',span_days:30,status:'pending',rental_item:'slide-a',booking_rental_items:[]}]);
 assert.equal((await readBatchRentalHolds({slugs:['slide-a'],date,window},f)).items[0].held,true);
});
test('invalid dates duplicates unknown rentals and cross-tenant inputs never read booking rows',async()=>{
 for(const change of [{date:'2026-02-30'},{date:'2026-12-02'},{date:'2027-06-03'},{slugs:['slide-a','slide-a']},{slugs:['private-unknown']},{tenantId:'other'}]){
  const f=fixture();await assert.rejects(()=>readBatchRentalHolds({slugs:['slide-a'],date,window,...change},f));assert.equal(f.queries,0);
 }
 assert.throws(()=>parseBatchRentalRequest(new URLSearchParams('rental_items=slide-a&date=2026-12-05&tenantId=other')));
 assert.throws(()=>parseBatchRentalRequest(new URLSearchParams('rental_items=slide-a&rental_item=slide-b&date=2026-12-05')));
 assert.throws(()=>parseBatchRentalRequest(new URLSearchParams('rental_items=slide-a&rental_items=slide-b&date=2026-12-05')));
});
test('truncated malformed or failed source never reports a free date',async()=>{
 for(const rows of [Array.from({length:501},()=>({})),[{event_date:'bad-date',span_days:1,status:'approved',rental_item:'slide-a',booking_rental_items:[]}],
 [{event_date:date,span_days:1,status:'cancelled',rental_item:'slide-a',booking_rental_items:[]}],
 [{event_date:date,span_days:1,status:'approved',rental_item:'slide-a'}]]){
  const f=fixture(rows);await assert.rejects(()=>readBatchRentalHolds({slugs:['slide-a'],date,window},f));
 }
 const f=fixture();f.loadRows=async()=>{throw Error('fixture-source-down')};await assert.rejects(()=>readBatchRentalHolds({slugs:['slide-a'],date,window},f));
});

test('exact source count must prove completeness even when the server row cap hides additional bookings',async()=>{
 for(const source of [[],{rows:[],count:null},{rows:[],count:501},{rows:[],count:1},{rows:Array.from({length:500},()=>({event_date:date,span_days:1,status:'approved',rental_item:'slide-a',booking_rental_items:[]})),count:501}]){
  const f=fixture();f.loadRows=async()=>source;
  await assert.rejects(()=>readBatchRentalHolds({slugs:['slide-a'],date,window},f),/incomplete/);
 }
});
test('invalid persisted spans fail closed instead of silently clamping; legacy null remains one day',async()=>{
 for(const span_days of [0,-1,31,1.5]){
  const f=fixture([{event_date:date,span_days,status:'approved',rental_item:'slide-a',booking_rental_items:[]}]);await assert.rejects(()=>readBatchRentalHolds({slugs:['slide-a'],date,window},f),/invalid/);
 }
 const f=fixture([{event_date:date,span_days:null,status:'approved',rental_item:'slide-a',booking_rental_items:[]}]);assert.equal((await readBatchRentalHolds({slugs:['slide-a'],date,window},f)).items[0].held,true);
});
