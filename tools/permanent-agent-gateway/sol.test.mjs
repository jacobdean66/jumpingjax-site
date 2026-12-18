import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createSol} from './sol.mjs';
test('Sol uses non-stored answers and cannot invoke a write tool',async()=>{
 const ask=createSol('synthetic-key',async(url,init)=>{
 const body=JSON.parse(init.body);
 assert.equal(url,'https://api.openai.com/v1/responses');
 assert.equal(body.model,'gpt-6.1-sol');assert.equal(body.store,false);assert.equal(body.tools,undefined);
 return Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text:'Checked'}]}]})
 });
 await ask(JSON.stringify({context:{},question:'Queue?'}),(status,data)=>{assert.equal(status,200);assert.equal(data.answer,'Checked')});
 await ask('{}',status=>assert.equal(status,400));
});
test('incomplete answers are never reported as complete',async()=>{
 const ask=createSol('synthetic-key',async()=>Response.json({status:'incomplete'}));
 await ask(JSON.stringify({context:{},question:'Queue?'}),status=>assert.equal(status,502));
});
