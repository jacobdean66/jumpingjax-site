import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { jax } from "./jax.mjs";
test("pairing requires a live call and current owner browser, one use, expires, no replay", async () => {
  let time = 0;
  const j = jax({ now: () => time }),
    id = randomUUID(),
    device = randomUUID();
  const phone = (op) => j.phone({ op, id }),
    web = (op, code) => j.web("a", { device, op, code });
  assert.equal((await phone("print")).connected, false);
  const { code } = await phone("pair");
  assert.equal(web("pair", code).paired, true);
  assert.equal(web("pair", code).paired, false);
  await phone("print");
  assert.equal(j.web("b", { op: "poll", device }).paired, false);
  assert.equal(web("poll").command, "print");
  assert.equal(web("poll").command, null);
  time += 15000;
  assert.equal((await phone("print")).connected, false);
  time += 900000;
  assert.equal(web("poll").paired, false);
  const next = await phone("pair");
  time += 121000;
  assert.equal(web("pair", next.code).paired, false);
  j.close();
});
test("history isolated by identity, supports deletion", () => {
  const j = jax();
  j.record("a", "t", "question", "answer");
  assert.equal(j.history("a", "t").length, 1);
  assert.deepEqual(j.history("b", "t"), []);
  j.web("b", { op: "forget", thread: "t" });
  assert.equal(j.history("a", "t").length, 1);
  j.web("a", { op: "forget", thread: "t" });
  assert.equal(j.history("a", "t").length, 0);
  j.close();
});
test("approved notes reach only the paired call and expire on disconnect",async()=>{
 const j=jax({reason:async(k,c,notes)=>notes}),id=randomUUID(),device=randomUUID();
 const reason=()=>j.phone({op:"reason",context:{},id});
 j.web("o",{op:"remember",kind:"note",body:"Offer weekday pickup",phone:true});
 j.web("o",{op:"remember",kind:"note",body:"Private",phone:false});
 assert.deepEqual(j.web("s",{op:"library"}).entries,[]);
 assert.deepEqual(await reason(),[]);
 const {code}=await j.phone({op:"pair",id});
 j.web("o",{op:"pair",code,device});
 assert.deepEqual(await reason(),["Offer weekday pickup"]);
 j.web("o",{op:"disconnect",device});
 assert.deepEqual(await reason(),[]);
 const {entries}=j.web("o",{op:"library"});
 j.web("o",{op:"discard",id:entries[0].id});
 assert.equal(j.entries("o").length,1);j.close()
});
test("voice notes need live pairing and cannot cross owner scopes",async()=>{
 const j=jax(), id=randomUUID(),device=randomUUID();
 const save=()=>j.phone({op:"reason",id,context:{saveNote:"ask about ages first"}});
 assert.equal((await save()).saved,false);
 const {code}=await j.phone({op:"pair",id});
 j.web("owner",{op:"pair",device,code});
 assert.equal((await save()).saved,true);
 assert.equal(j.entries("owner")[0].phone,1);
 assert.equal(j.entries("other").length,0);
 await j.phone({op:"end",id});
 assert.equal((await save()).saved,false);j.close()
});
