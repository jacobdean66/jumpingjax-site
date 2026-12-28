import { randomUUID } from "node:crypto";
import type { PublicationTargetDefinition } from "../social-publication-targets";
import type { SocialMetaDiscoveredAssetRow as Asset } from "./social-meta-asset-discovery-service";

const validId = (id: unknown): id is string => typeof id === "string" && /^[1-9]\d{0,29}$/.test(id);

export function matchesMetaTarget(target: PublicationTargetDefinition, asset: Asset): boolean {
  if (!target.enabled || !target.ownerManaged || asset.provider !== "meta" ||
      target.platform !== asset.publication_target_platform || target.targetType !== asset.asset_kind ||
      asset.publication_target_type !== asset.asset_kind || !validId(asset.external_asset_id) ||
      target.externalId !== asset.external_asset_id) return false;
  if (asset.asset_kind === "facebook_page") return target.platform === "facebook";
  return target.platform === "instagram" && asset.asset_kind === "instagram_business_account" &&
    validId(asset.parent_external_asset_id) && target.metadata.parentPageId === asset.parent_external_asset_id &&
    typeof target.metadata.parentPageTargetId === "string" && !!target.metadata.parentPageTargetId.trim();
}

export function instagramTarget(pageTargetId: string, pageId: string, sessionId: string, asset: Asset): PublicationTargetDefinition | null {
  if (!pageTargetId.trim() || !validId(pageId) || !sessionId.trim() ||
      asset.oauth_session_id !== sessionId || !asset.display_name?.trim() ||
      asset.asset_kind !== "instagram_business_account") return null;
  const now = new Date().toISOString();
  const target: PublicationTargetDefinition = {
    targetId: randomUUID(), externalId: asset.external_asset_id,
    displayName: asset.display_name.trim(), ownerManaged: true, enabled: true,
    platform: "instagram", targetType: "instagram_business_account",
    createdAt: now, updatedAt: now,
    metadata: { parentPageTargetId: pageTargetId, parentPageId: pageId },
    capabilities: {
      capabilityKinds: [], computedOnly: true, authoritative: false,
      grantsPublishingPermission: false, publishesNothing: true, schedulesNothing: true,
      recordsNoMetrics: true, performsNoLearning: true,
      mediaConstraints: { supportedMediaTypes: ["image"], maxImageCount: 1, maxVideoCount: 0,
        maxVideoDurationSeconds: null, supportedAspectRatios: [] },
      copyConstraints: { maxCaptionCharacters: null, supportsHashtags: false, supportsLinks: false },
    },
  };
  return matchesMetaTarget(target, asset) ? target : null;
}
