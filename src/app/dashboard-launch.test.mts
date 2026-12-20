import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { default: manifest } = createRequire(import.meta.url)("./manifest.ts");
import { GET } from "./waiver-app.webmanifest/route.ts";

test("both manifests start at Front Desk and focus a running app without navigation", async () => {
  const legacy = await GET().json();
  assert.equal(legacy.id, "/admin/check-in");
  assert.equal(manifest().id, "/admin");
  for (const app of [manifest(), legacy]) {
    assert.equal(app.start_url, "/admin");
    assert.ok(app.start_url.startsWith(app.scope));
    assert.equal(app.display, "standalone");
    assert.equal(app.launch_handler.client_mode, "focus-existing");
  }
  assert.equal(legacy.shortcuts[0].url, "/admin/check-in");
});
