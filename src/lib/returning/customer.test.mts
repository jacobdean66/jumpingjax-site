import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign,randomUUID} from 'node:crypto';
import {sessionFor,readSession,codeArgs,reviewKey} from './session.ts';
import {verifyRead} from './calls.ts';
import {apply,commit,preview,review,list} from './bookings.ts';
process.env.SUPABASE_SERVICE_ROLE_KEY='offline only'.repeat(4);
const email='caller@example.org';
const session=readSession(sessionFor(email))!;
test('session scope, tampering and TTL',()=>{
 const token=sessionFor(email);
 assert.equal(readSession(token)?.email,email);
 assert.equal(readSession(token+'x'),null);
 assert.equal(readSession('A'+token.substring(1)),null);
 assert.equal(readSession(token,Date.now()+901000),null);
 assert.notEqual(codeArgs(email,'a','12345678').p_code,codeArgs(email,'b','12345678').p_code);
 assert.notEqual(reviewKey(session,{date:'a'}),reviewKey(session,{date:'b'}));
 assert.notEqual(reviewKey(session,{date:'a'}),reviewKey(readSession(sessionFor(email))!,{date:'a'}));
});
test('phone grants bind approved operations, tenant, time and call',()=>{
 const keys=generateKeyPairSync('ed25519'),key=keys.publicKey.export({type:'spki',format:'pem'}).toString();
 function request(overrides={}){
 const payload=JSON.stringify({tenant:'jumping-jax',tool:'booking.return.read.v1',action:'read',nonce:randomUUID(),call:'b'.repeat(64),expires:20000,...overrides});
 return {payload,signature:sign(null,Buffer.from(payload),keys.privateKey).toString('base64url')};
 }
 const r=request();
 assert.equal(verifyRead(r,10000,key).action,'read');
 assert.throws(()=>verifyRead(r,10000));
 assert.throws(()=>verifyRead(r,30000,key));
 for(const bad of [{action:'cancel'},{id:'1'},{tenant:'other'},{code:'1234567'}])assert.throws(()=>verifyRead(request(bad),10000,key));
});
test('cannot choose email, force price or skip final approval',async()=>{
 const x={kind:'rental',id:'1',change:'move',date:'2027-01-03',time:null,action:'review'};
 assert.ok(preview.safeParse(x).success);
 assert.ok(!preview.safeParse({...x,email}).success);
 assert.ok(!preview.safeParse({...x,total:1}).success);
 assert.ok(!commit.safeParse({...x,action:'apply'}).success);
 const op={...x,action:'apply',operation:randomUUID(),revision:'a'.repeat(64),approval:'c'.repeat(64),approved:true};
 await assert.rejects(apply({} as never,session,commit.parse(op)),/Error/);
});
test('only exact email matches survive the query',async()=>{
 const db={from:()=>({select(){return this},ilike(){return this},in(){return this},order(){return this},limit:()=>({data:[{id:12,customer_email:email,event_date:'2027-01-01'},{id:23,customer_email:'someone@example.org'}]})})};
 assert.deepEqual((await list(db as never,email)).map(b=>b.id),['12']);
 await assert.rejects(review({rpc:()=>({data:null})} as never,session,{kind:'facility',id:randomUUID(),change:'cancel',date:null,time:null}));
});
