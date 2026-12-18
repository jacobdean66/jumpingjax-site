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
test("visual questions use a single image and skip saved chat",async()=>{
 const ask=createSol("test-key",async(url,init)=>{
 const body=JSON.parse(init.body);
 assert.equal(body.input[0].content[1].type,"input_image");
 assert.equal(body.store,false);
 return Response.json({status:"completed",output:[{type:"message",content:[{type:"output_text",text:"A label"}]}]})
 },{record(){throw Error("saved")}});
 await ask(JSON.stringify({context:{},question:"What?",screen:"data:image/jpeg;base64,/9j/AAAA",thread:"1".repeat(36)}),(s,d)=>{assert.equal(s,200);assert.equal(d.saved,false)},"a");
});
test("computer assistance returns a proposal without a write tool or saved chat",async()=>{
 const step={index:1,value:""};
 const ask=createSol("test-key",async(url,init)=>{
 const body=JSON.parse(init.body);
 assert.equal(body.tools,undefined);
 assert.equal(body.store,false);
 assert.ok(body.text.format.strict);
 return Response.json({status:"completed",output:[{type:"message",content:[{type:"output_text",text:JSON.stringify({answer:"Open the form",draft:step})}]}]})
 },{record(){throw Error("saved")}});
 await ask(JSON.stringify({mode:"assist",context:{controls:[[1,"click","Add"]]},question:"Open the form"}),(s,d)=>{assert.equal(s,200);assert.equal(d.saved,false);assert.deepEqual(d.draft,step)},"a");
});
