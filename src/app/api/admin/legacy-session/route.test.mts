import assert from "node:assert/strict";
import test from "node:test";
import { GET } from "./route";
import { verifyAdminSessionValue } from "@/lib/admin/delivery-auth";

test("legacy token creates a secure session and returns only to the configured production origin", async () => {
  const keys=["NODE_ENV","VERCEL_ENV","ADMIN_OWNER_PASSWORD","ADMIN_SESSION_SECRET"];
  const previous=keys.map(key=>process.env[key]);
  try {
    Object.assign(process.env,{NODE_ENV:"production",VERCEL_ENV:"production",ADMIN_OWNER_PASSWORD:"synthetic-legacy-fixture",ADMIN_SESSION_SECRET:"synthetic-signing-fixture"});
    const response=await GET(new Request("http://0.0.0.0:3000/api/admin/legacy-session?token=synthetic-legacy-fixture&return_to=%2Fadmin%3Fview%3Dday"));
    assert.equal(response.status,303);
    assert.equal(response.headers.get("location"),"https://jumpingjaxllc.com/admin?view=day");
    const cookie=response.headers.get("set-cookie")!;
    assert.match(cookie,/HttpOnly/i);assert.match(cookie,/; Secure/i);assert.match(cookie,/SameSite=Lax/i);
    const value=decodeURIComponent(cookie.split(";",1)[0].slice(cookie.indexOf("=")+1));
    assert.equal(verifyAdminSessionValue(value).ok,true);
    const rejected=await GET(new Request("https://untrusted.invalid/api/admin/legacy-session?token=invalid"));
    assert.equal(rejected.headers.get("location"),"https://jumpingjaxllc.com/admin");
    const external=await GET(new Request("http://0.0.0.0:3000/api/admin/legacy-session?token=synthetic-legacy-fixture&return_to=https%3A%2F%2Funtrusted.invalid"));
    assert.equal(external.headers.get("location"),"https://jumpingjaxllc.com/admin");
  } finally {
    keys.forEach((key,index)=>{if(previous[index]===undefined)delete process.env[key];else process.env[key]=previous[index];});
  }
});
