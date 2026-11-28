import test from "node:test";
import assert from "node:assert/strict";
import { createAdminSessionValue, verifyAdminSessionValue } from "../admin/delivery-auth";
import { proxy } from "../../proxy";
import { NextRequest } from "next/server";
process.env.ADMIN_SESSION_SECRET = "synthetic-browser-scope-test-secret";

test("scoped browser identity expires and keeps the read-only permission", () => {
  const identity = { id: "owner", username: "owner", name: "Test browser", role: "owner" as const, readOnly: true, agentExpiresAt: Date.now() + 60_000 };
  const valid = verifyAdminSessionValue(createAdminSessionValue(identity));
  assert(valid.ok);assert.equal(valid.identity.readOnly,true);
  const expired = createAdminSessionValue({ ...identity, agentExpiresAt: Date.now() - 1 });
  assert.equal(verifyAdminSessionValue(expired).ok,false);
});
test("agent browser writes are denied before booking and admin handlers", () => {
  const value = createAdminSessionValue({ id:"owner",username:"owner",name:"Test",role:"owner",readOnly:true,agentExpiresAt:Date.now()+60_000 });
  for(const path of ["/api/book","/api/facility/book","/api/admin/inventory/delete"]){
    const request=new NextRequest("https://jumpingjaxllc.com"+path,{method:"POST",headers:{Cookie:"jumpingjax-admin-session="+value}});
    assert.equal(proxy(request).status,403);
  }
  const page=new NextRequest("https://jumpingjaxllc.com/admin/rentals",{headers:{Cookie:"jumpingjax-admin-session="+value}});
  assert.equal(proxy(page).status,200);
});
test("regular owner sessions retain their existing permissions",()=>{
  const value=createAdminSessionValue({id:"owner",username:"owner",name:"Test",role:"owner"});
  const request=new NextRequest("https://jumpingjaxllc.com/api/book",{method:"POST",headers:{Cookie:"jumpingjax-admin-session="+value}});
  assert.equal(proxy(request).status,200);
});
