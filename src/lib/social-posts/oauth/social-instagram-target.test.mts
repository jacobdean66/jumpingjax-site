import assert from "node:assert/strict";
import { test } from "node:test";

import {
  configurePublicationTargetStoreTestDependencies,
  createPublicationTarget,
  getPublicationTargetById,
} from "../social-publication-target-store";
import type { SocialPublicationTargetRow } from "../social-publication-target-persistence";
import type { SocialMetaDiscoveredAssetRow } from "./social-meta-asset-discovery-service";
import { instagramTarget, matchesMetaTarget } from "./social-instagram-target";

const pageTargetId = "00000000-0000-4000-8000-000000000001";
const pageId = "1234567890";
const sessionId = "oauth-session:synthetic";
const asset: SocialMetaDiscoveredAssetRow = {
  discovered_asset_id: "discovered-asset:run:ig:999",
  discovery_run_id: "run",
  oauth_session_id: sessionId,
  provider: "meta",
  asset_kind: "instagram_business_account",
  external_asset_id: "999",
  display_name: "Synthetic Studio",
  parent_external_asset_id: pageId,
  external_asset_id_redacted: "***99",
  display_name_redacted: "S***",
  parent_external_asset_id_redacted: "***90",
  publication_target_platform: "instagram",
  publication_target_type: "instagram_business_account",
  created_at: "2026-01-02T00:00:00.000Z",
};

function make(change: Partial<SocialMetaDiscoveredAssetRow> = {}) {
  return instagramTarget(pageTargetId, pageId, sessionId, { ...asset, ...change });
}

test("creates a distinct Instagram target without granting publish permission", () => {
  const target = make();
  assert.ok(target);
  assert.notEqual(target.targetId, pageTargetId);
  assert.match(target.targetId, /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i);
  assert.equal(target.externalId, asset.external_asset_id);
  assert.equal(target.platform, "instagram");
  assert.equal(target.targetType, "instagram_business_account");
  assert.equal(target.ownerManaged, true);
  assert.equal(target.enabled, true);
  assert.equal(target.capabilities.authoritative, false);
  assert.equal(target.capabilities.grantsPublishingPermission, false);
  assert.equal(target.capabilities.publishesNothing, true);
  assert.equal(target.capabilities.schedulesNothing, true);
});

test("creation requires a current Meta discovery for this Page and session", () => {
  assert.equal(make({ oauth_session_id: "oauth-session:older" }), null);
  assert.equal(make({ provider: "other" as typeof asset.provider }), null);
  assert.equal(make({ asset_kind: "facebook_page" }), null);
  assert.equal(make({ external_asset_id: "" }), null);
  assert.equal(make({ parent_external_asset_id: null }), null);
  assert.equal(make({ parent_external_asset_id: "1234567891" }), null);
});

test("binding requires an exact external identity, parent Page and platform", () => {
  const target = make();
  assert.ok(target);
  assert.equal(matchesMetaTarget(target, asset), true);
  assert.equal(matchesMetaTarget({ ...target, externalId: "998" }, asset), false);
  assert.equal(matchesMetaTarget(target, { ...asset, external_asset_id: "998" }), false);
  assert.equal(matchesMetaTarget(target, { ...asset, parent_external_asset_id: null }), false);
  assert.equal(matchesMetaTarget(target, { ...asset, parent_external_asset_id: "1234567891" }), false);
  assert.equal(matchesMetaTarget({ ...target, platform: "facebook" }, asset), false);
  assert.equal(matchesMetaTarget({ ...target, targetType: "facebook_page" }, asset), false);
  assert.equal(matchesMetaTarget(target, { ...asset, asset_kind: "facebook_page" }), false);
});

test("real store round trip preserves the Instagram identity and parent without updating Facebook", async () => {
  const rows: SocialPublicationTargetRow[] = [];
  configurePublicationTargetStoreTestDependencies({
    async insertTarget(row) { rows.push(structuredClone(row)); return row; },
    async updateTarget() { assert.fail("creation must never replace a target"); },
    async getTargetById(id) { return rows.find(row => row.publication_target_id === id) ?? null; },
    async listTargets() { return [...rows]; },
    async listEnabledTargets() { return rows.filter(row => row.enabled); },
  });
  try {
    const target = make();
    assert.ok(target);
    const created = await createPublicationTarget(target);
    assert.equal(created.ok, true);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].publication_target_id, target.targetId);
    assert.notEqual(rows[0].publication_target_id, pageTargetId);
    assert.equal(rows[0].external_target_id, asset.external_asset_id);
    const loaded = await getPublicationTargetById(target.targetId);
    assert.ok(loaded.ok);
    assert.equal(matchesMetaTarget(loaded.value, asset), true);
    assert.equal(matchesMetaTarget(loaded.value, { ...asset, parent_external_asset_id: "111" }), false);
    assert.equal(loaded.value.capabilities.grantsPublishingPermission, false);
    assert.equal(loaded.value.capabilities.publishesNothing, true);
  } finally {
    configurePublicationTargetStoreTestDependencies(null);
  }
});
