import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {readConversation} from './call-reader.mjs';
test('Owner transcript requires fresh proof, exact call, existing consent and retention',()=>{
 const key=Buffer.alloc(32,3), sign=s=>createHmac('sha256',key).update(s).digest('hex');
 const issue=(name,time=Date.now())=>{const id=sign('session:'+name);return {id,time,signature:sign('owner-transcript:'+time+':'+id)}};
 const calls={iterate:()=>[{call_id:'first'},{call_id:'second'}]};
 const store={read:({callId})=>callId==='second'?{expiresAt:123,events:[{role:'assistant',delivery:'completed',occurredAt:99,text:'Welcome',source:'private'}]}:null};
 const get=p=>readConversation(p,key,calls,store);
 assert.equal(get({...issue('second'),signature:'0'.repeat(64)})[0],403);
 assert.equal(get(issue('second',Date.now()-40000))[0],403);
 assert.equal(get(issue('other'))[0],404);
 assert.equal(get(issue('first'))[0],404);
 assert.deepEqual(get(issue('second')),[200,{expiresAt:123,events:[{role:'assistant',delivery:'completed',occurredAt:99,text:'Welcome'}]}]);
});
