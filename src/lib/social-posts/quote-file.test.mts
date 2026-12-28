import {test} from "node:test";
import assert from "node:assert/strict";
import {fillQuoteFile,readQuoteFile} from "./quote-file";

const header="environment,workspace,offer,rule,policy,approved_case,case,base_usd,coupon_usd,bundle_usd,fee_usd,observed_at,quote_ref,quoted_usd";
const cases=["base","coupon","bundle","coupon_bundle","fee","coupon_fee","bundle_fee","coupon_bundle_fee"];
const file=[header,...cases.map((key,i)=>["sandbox","jjx","demo@1","RULE-1","Best single discount","base",key,"150.00",i&1?"10.00":"0.00","0.00",i&4?"15.00":"0.00","","",""].join(","))].join("\r\n")+"\r\n";

test("rejects foreign, filled, malformed and altered rows before sending",async()=>{
  let calls=0;
  for(const s of [file.replaceAll("jjx","other"),file.replace("jjx","other"),file.replaceAll("demo","=SUM()"),file.replace("coupon_bundle","fee"),file.replace("150.00","200.00"),file.replace(",,,",",,Q-1,"),file.replace("bundle,150.00,0.00,0.00","bundle,150.00,0.00,3.00"),file.repeat(2)]){
    await assert.rejects(fillQuoteFile(s,"bounce",25,async()=>{calls++;throw Error();}));
  }
  assert.equal(calls,0);
});
test("sample requests use same-origin owner session and no file metadata",async()=>{
  let n=0;
  const output=await fillQuoteFile(file,"bounce",45,async(url,init)=>{
    assert.equal(url,"/api/admin/rentals/sandbox-quote");
    assert.equal(init?.credentials,"same-origin");
    assert.equal(init?.redirect,"error");
    assert.deepEqual(JSON.parse(String(init?.body)),{items:[{slug:"bounce",quantity:1}],duration:"One Day",promotion:!!(n&1),distanceMiles:n&4?45:0});
    n++;
    return Response.json(n===1?{ref:"Q-1",rejected:true}:{ref:"Q-"+n,cents:15005});
  });
  assert.equal(n,8);
  assert.match(output,/,Q-1,REJECTED\r\n/);
  assert.match(output,/,Q-8,150.05\r\n/);
  assert.throws(()=>readQuoteFile(output));
});
test("stops on missing access, interrupted checks and duplicate receipts",async()=>{
  let n=0;
  await assert.rejects(fillQuoteFile(file,"bounce",45,async()=>{n++;return new Response(null,{status:403});}),/Sign in/);
  assert.equal(n,1);
  await assert.rejects(fillQuoteFile(file,"bounce",45,async()=>{n++;throw Error("interrupted");}),/interrupted/);
  assert.equal(n,2);
  await assert.rejects(fillQuoteFile(file,"bounce",45,async()=>{n++;return Response.json({ref:"Q-7",cents:100});}),/duplicate/);
  assert.equal(n,4);
});
