import assert from "node:assert/strict";
import test from "node:test";

import {
  CANONICAL_PRODUCTION_SITE_URL,
  buildAbsoluteUrl,
  getCanonicalSiteUrl,
  resolveEmailSiteUrl,
} from "./site-url";
import {
  facilityConfirmLink,
  rentalConfirmLink,
} from "./rentals/rental-site-url";
import { absoluteSeoUrl, getSeoBaseUrl } from "./seo/site-url";

const ORIGINAL_ENV = {
  NODE_ENV: process.env.NODE_ENV,
  VERCEL_ENV: process.env.VERCEL_ENV,
  NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
  VERCEL_URL: process.env.VERCEL_URL,
  VERCEL_BRANCH_URL: process.env.VERCEL_BRANCH_URL,
  JUMPINGJAX_STAGING_SITE_URL: process.env.JUMPINGJAX_STAGING_SITE_URL,
  APPROVAL_TOKEN_SECRET: process.env.APPROVAL_TOKEN_SECRET,
};

function restoreEnvironment() {
  for (const [key, value] of Object.entries(ORIGINAL_ENV)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

test.afterEach(restoreEnvironment);

test("production URL resolution is HTTPS and pinned to the apex .com", () => {
  (process.env as Record<string, string | undefined>).NODE_ENV = "production";
  process.env.VERCEL_ENV = "production";
  process.env.NEXT_PUBLIC_SITE_URL = "https://jumpingjaxllc.net";
  process.env.VERCEL_URL = "jumpingjax-site-example.vercel.app";

  assert.equal(CANONICAL_PRODUCTION_SITE_URL, "https://jumpingjaxllc.com");
  assert.equal(getCanonicalSiteUrl(), "https://jumpingjaxllc.com");
  assert.equal(
    resolveEmailSiteUrl("https://jumpingjaxllc.net/rentals"),
    "https://jumpingjaxllc.com",
  );
  assert.match(resolveEmailSiteUrl(), /^https:\/\//);
  assert.doesNotMatch(resolveEmailSiteUrl(), /\.net|vercel\.app|localhost/);
});

test("Coolify staging uses only its explicitly trusted HTTPS origin", () => {
  (process.env as Record<string, string | undefined>).NODE_ENV = "production";
  delete process.env.VERCEL_ENV;
  process.env.JUMPINGJAX_STAGING_SITE_URL = "https://jjx-staging.185.183.52.5.sslip.io";
  assert.equal(resolveEmailSiteUrl("https://untrusted.example/booking"), "https://jjx-staging.185.183.52.5.sslip.io");
  process.env.APPROVAL_TOKEN_SECRET = "test-only-approval-secret-that-is-over-32-characters";
  assert.ok(rentalConfirmLink(resolveEmailSiteUrl(), "synthetic-booking", "confirm")
    .startsWith("https://jjx-staging.185.183.52.5.sslip.io/api/rentals/confirm?token="));
  for (const invalid of [
    "http://jjx-staging.185.183.52.5.sslip.io",
    "https://jjx-staging.185.183.52.5.sslip.io.attacker.example",
    "https://user@jjx-staging.185.183.52.5.sslip.io",
    "https://jjx-staging.185.183.52.5.sslip.io/other",
  ]) {
    process.env.JUMPINGJAX_STAGING_SITE_URL = invalid;
    assert.throws(() => resolveEmailSiteUrl(), /Unrecognized staging origin/);
  }
  process.env.JUMPINGJAX_STAGING_SITE_URL = "https://jjx-staging.185.183.52.5.sslip.io";
  process.env.VERCEL_ENV = "production";
  assert.throws(() => resolveEmailSiteUrl(), /Conflicting deployment identity/);
  process.env.VERCEL_ENV = "preview";
  process.env.VERCEL_URL = "jumpingjax-preview.vercel.app";
  assert.throws(() => resolveEmailSiteUrl(), /Conflicting deployment identity/);
});

test("Coolify PR preview links stay on its bounded protected PR origin", () => {
  (process.env as Record<string, string | undefined>).NODE_ENV = "production";
  delete process.env.VERCEL_ENV;
  process.env.JUMPINGJAX_STAGING_SITE_URL = "https://252.jjx-staging.185.183.52.5.sslip.io";
  process.env.APPROVAL_TOKEN_SECRET = "test-only-approval-secret-that-is-over-32-characters";
  assert.equal(resolveEmailSiteUrl(), "https://252.jjx-staging.185.183.52.5.sslip.io");
  assert.ok(rentalConfirmLink(resolveEmailSiteUrl(), "synthetic-preview", "confirm")
    .startsWith("https://252.jjx-staging.185.183.52.5.sslip.io/api/rentals/confirm?token="));
  for (const invalid of [
    "https://0.jjx-staging.185.183.52.5.sslip.io",
    "https://2147483648.jjx-staging.185.183.52.5.sslip.io",
    "https://252.jjx-staging.185.183.52.5.sslip.io:443",
    "https://252.jjx-staging.185.183.52.5.sslip.io/path",
    "https://user@252.jjx-staging.185.183.52.5.sslip.io",
    "https://252.jjx-staging.185.183.52.5.sslip.io.evil.example",
  ]) {
    process.env.JUMPINGJAX_STAGING_SITE_URL = invalid;
    assert.throws(() => resolveEmailSiteUrl(), /Unrecognized staging origin/);
  }
});

test("local development can use localhost", () => {
  (process.env as Record<string, string | undefined>).NODE_ENV = "development";
  delete process.env.VERCEL_ENV;
  process.env.NEXT_PUBLIC_SITE_URL = "http://localhost:3000/";

  assert.equal(resolveEmailSiteUrl(), "http://localhost:3000");
});

test("Preview links use the trusted branch origin even with a production Node build", () => {
  (process.env as Record<string, string | undefined>).NODE_ENV = "production";
  process.env.VERCEL_ENV = "preview";
  process.env.NEXT_PUBLIC_SITE_URL = CANONICAL_PRODUCTION_SITE_URL;
  process.env.VERCEL_BRANCH_URL = "jumpingjax-site-git-test.vercel.app";
  process.env.VERCEL_URL = "jumpingjax-site-build.vercel.app";
  assert.equal(resolveEmailSiteUrl("https://untrusted.example/booking"), "https://jumpingjax-site-git-test.vercel.app");
  delete process.env.VERCEL_BRANCH_URL;
  assert.equal(resolveEmailSiteUrl(), "https://jumpingjax-site-build.vercel.app");
  process.env.VERCEL_URL = "jumpingjax.vercel.app.attacker.example";
  assert.equal(resolveEmailSiteUrl("https://untrusted.example/booking"), CANONICAL_PRODUCTION_SITE_URL);
});

test("rental and facility action links use canonical encoded URLs without duplicate slashes", () => {
  process.env.APPROVAL_TOKEN_SECRET = "test-only-approval-secret-that-is-over-32-characters";
  const rentalConfirm = rentalConfirmLink(
    "https://jumpingjaxllc.com///",
    "rental / 42",
    "confirm",
  );
  const rentalReject = rentalConfirmLink(
    CANONICAL_PRODUCTION_SITE_URL,
    "rental-42",
    "reject",
  );
  const facilityConfirm = facilityConfirmLink(
    CANONICAL_PRODUCTION_SITE_URL,
    "facility / 7",
    "confirm",
  );
  const facilityReject = facilityConfirmLink(
    CANONICAL_PRODUCTION_SITE_URL,
    "facility-7",
    "reject",
  );

  for (const url of [rentalConfirm, rentalReject, facilityConfirm, facilityReject]) {
    assert.equal(new URL(url).origin, CANONICAL_PRODUCTION_SITE_URL);
    assert.doesNotMatch(url.replace("https://", ""), /\/\//);
    assert.doesNotMatch(url, /jumpingjaxllc\.net/);
  }
  for (const url of [rentalConfirm, rentalReject, facilityConfirm, facilityReject]) {
    assert.ok(new URL(url).searchParams.get("token"));
    assert.equal(new URL(url).searchParams.has("id"), false);
    assert.equal(new URL(url).searchParams.has("action"), false);
  }
});

test("canonical metadata and SEO URLs use the apex .com", () => {
  assert.equal(getSeoBaseUrl(), CANONICAL_PRODUCTION_SITE_URL);
  assert.equal(absoluteSeoUrl("/rentals"), "https://jumpingjaxllc.com/rentals");
  assert.equal(
    buildAbsoluteUrl("//facility-parties"),
    "https://jumpingjaxllc.com/facility-parties",
  );
});
