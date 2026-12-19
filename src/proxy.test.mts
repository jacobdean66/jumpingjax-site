import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server";

import { proxy } from "./proxy";

test("legacy .net hosts redirect matching paths and preserve safe query parameters", () => {
  const response = proxy(
    new NextRequest(
      "https://jumpingjaxllc.net/api/rentals/confirm?id=booking-42&action=confirm&utm_source=legacy",
    ),
  );

  assert.equal(response.status, 308);
  assert.equal(
    response.headers.get("location"),
    "https://jumpingjaxllc.com/api/rentals/confirm?id=booking-42&action=confirm&utm_source=legacy",
  );
});

test("legacy redirects remove OAuth and authentication secrets", () => {
  const response = proxy(
    new NextRequest(
      "https://www.jumpingjaxllc.net/rentals?source=legacy&code=oauth-code&state=oauth-state&TOKEN=secret",
    ),
  );
  const location = new URL(response.headers.get("location")!);

  assert.equal(location.origin, "https://jumpingjaxllc.com");
  assert.equal(location.pathname, "/rentals");
  assert.equal(location.searchParams.get("source"), "legacy");
  assert.equal(location.searchParams.has("code"), false);
  assert.equal(location.searchParams.has("state"), false);
  assert.equal(location.searchParams.has("TOKEN"), false);
});

test("canonical and preview hosts do not redirect", () => {
  const canonical = proxy(new NextRequest("https://jumpingjaxllc.com/rentals"));
  const preview = proxy(
    new NextRequest("https://jumpingjax-site-preview.vercel.app/rentals"),
  );

  assert.equal(canonical.headers.get("location"), null);
  assert.equal(preview.headers.get("location"), null);
});

test("standalone internal URL preserves the allowlisted request host redirect", () => {
  const response = proxy(new NextRequest("http://0.0.0.0:3000/rentals?token=fixture&category=slides", {
    headers: { host: "jumpingjaxllc.net", "x-forwarded-host": "untrusted.invalid" },
  }));
  assert.equal(response.status, 308);
  assert.equal(response.headers.get("location"), "https://jumpingjaxllc.com/rentals?category=slides");
});

test("forwarded host alone cannot trigger a legacy redirect", () => {
  const response = proxy(new NextRequest("http://0.0.0.0:3000/", {
    headers: { host: "jumpingjaxllc.com", "x-forwarded-host": "jumpingjaxllc.net" },
  }));
  assert.equal(response.headers.get("location"), null);
});

test("legacy admin token bridge uses the trusted production origin with an internal standalone URL", () => {
  const previous = process.env.NODE_ENV;
  try {
    (process.env as Record<string,string|undefined>).NODE_ENV = "production";
    const response = proxy(new NextRequest("http://0.0.0.0:3000/admin?token=synthetic-token&view=day", {headers:{host:"untrusted.invalid","x-forwarded-host":"untrusted.invalid"}}));
    const location = new URL(response.headers.get("location")!);
    assert.equal(location.origin,"https://jumpingjaxllc.com");
    assert.equal(location.pathname,"/api/admin/legacy-session");
    assert.equal(location.searchParams.get("return_to"),"/admin?view=day");
  } finally {
    (process.env as Record<string,string|undefined>).NODE_ENV=previous;
  }
});

test("development admin bridge retains its local request origin", () => {
  const previous=process.env.NODE_ENV;
  try {
    (process.env as Record<string,string|undefined>).NODE_ENV="development";
    const response=proxy(new NextRequest("http://localhost:3000/admin?token=synthetic-local-token"));
    assert.equal(new URL(response.headers.get("location")!).origin,"http://localhost:3000");
  } finally {(process.env as Record<string,string|undefined>).NODE_ENV=previous;}
});
