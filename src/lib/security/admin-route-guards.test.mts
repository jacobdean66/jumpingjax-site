import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const adminApi = join(root, "src/app/api/admin");
const GUARD = /verifyAdminAccess|verifyAdminDeliveryToken|verifyAdminOwnerAccess|verifyAdminStaffLogin|verifyAdminLogin|requireStaffAuth|requireOwnerAuth|permanentAgentRoute|authorized\(/;

// Reviewed routes that authenticate another way. Add one only with a reason.
const REVIEWED: Record<string, { reason: string; evidence: RegExp }> = {
  "agents/nomination-proof/callback/route.ts": {
    reason: "Local preview only, fixture senders only",
    evidence: /if \(!isLocalAgentPreviewEnabled\(\)\) return NextResponse\.json\([^\n]*404/,
  },
  "social-oauth/callback/route.ts": {
    reason: "OAuth state is verified by the callback service",
    evidence: /handleMetaOAuthCallback\(\{\s*oauthState:/,
  },
};

function routes(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? routes(join(dir, entry.name))
      : entry.name === "route.ts" ? [join(dir, entry.name)] : [],
  );
}

test("every admin API route has an access check or a reviewed exception", () => {
  const files = routes(adminApi);
  assert.ok(files.length > 100, "admin routes were not found");
  const unguarded: string[] = [];
  for (const file of files) {
    const name = relative(adminApi, file);
    const source = readFileSync(file, "utf8");
    const exception = REVIEWED[name];
    if (exception ? !exception.evidence.test(source) : !GUARD.test(source)) unguarded.push(name);
  }
  assert.deepEqual(unguarded, []);
});

test("campaign settings check the owner before reading the request", () => {
  const source = readFileSync(join(adminApi, "campaigns/air-hockey/route.ts"), "utf8");
  const body = source.slice(source.indexOf("export async function POST"));
  assert.ok(body.indexOf("verifyAdminOwnerAccess()") > 0);
  assert.ok(body.indexOf("verifyAdminOwnerAccess()") < body.indexOf("request.json()"));
  assert.ok(body.indexOf("validateOwnerPost(request)") < body.indexOf("request.json()"));
});
