import assert from "node:assert/strict";
import { test } from "node:test";
import { validateOwnerPost } from "./request-guard";

const stage = "jjx-staging.185.183.52.5.sslip.io";
const preview = "252." + stage;
function form(host: string, url = "http://127.0.0.1:3000/api/admin", proto = "https") {
  return new Request(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: "https://" + host,
      host,
      "x-forwarded-host": host,
      "x-forwarded-proto": proto,
    },
  });
}

test("owner forms use the configured staging origin behind the HTTPS proxy", () => {
  const prior = process.env;
  try {
    process.env = { ...prior };
    delete process.env.VERCEL_ENV;
    delete process.env.JJX_SELF_HOSTED_ENV;
    for (const host of [stage, preview]) {
      process.env.JUMPINGJAX_STAGING_SITE_URL = "https://" + host;
      process.env.NEXT_PUBLIC_SITE_URL = "https://" + host;
      assert.equal(validateOwnerPost(form(host)), null);
      assert.equal(validateOwnerPost(form(host === stage ? preview : stage))?.status, 403);
      assert.equal(validateOwnerPost(form(host, undefined, "http"))?.status, 403);
      for (const header of ["host", "x-forwarded-host", "x-forwarded-proto"]) {
        const incomplete = form(host);
        incomplete.headers.delete(header);
        assert.equal(validateOwnerPost(incomplete)?.status, 403);
      }
    }
    process.env.VERCEL_ENV = "preview";
    assert.equal(validateOwnerPost(form(preview))?.status, 403);
    delete process.env.VERCEL_ENV;
    delete process.env.JUMPINGJAX_STAGING_SITE_URL;
    assert.equal(validateOwnerPost(form(stage))?.status, 403);
    process.env.NEXT_PUBLIC_SITE_URL = "https://example.invalid";
    assert.equal(validateOwnerPost(form("example.invalid", "https://example.invalid/api/admin")), null);
    assert.equal(validateOwnerPost(form(stage))?.status, 403);
  } finally {
    process.env = prior;
  }
});
