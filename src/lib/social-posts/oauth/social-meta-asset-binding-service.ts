import { matchesMetaTarget } from "./social-instagram-target";
import { createServiceRoleClient, isSupabaseServiceConfigured } from "../../supabase/admin";
import { getPublicationTargetById } from "../social-publication-target-store";
import {
  publicationTargetTypeMatchesAssetKind,
  validateDiscoveredProviderAsset,
  type DiscoveredProviderAsset,
} from "./social-oauth-asset-domain";
import { createMetaBindingId } from "./social-meta-asset-discovery-service";
import type { SocialMetaDiscoveredAssetRow } from "./social-meta-asset-discovery-service";
import { loadConnectedMetaOAuthSession } from "./social-oauth-token-loader";
import {
  isSocialOAuthConnectConfigured,
  resolveSocialOAuthRuntimeConfig,
  type SocialOAuthRuntimeConfig,
} from "./social-oauth-config";

export type SocialMetaPublicationTargetBindingRow = Readonly<{
  binding_id: string;
  publication_target_id: string;
  oauth_session_id: string;
  discovered_asset_id: string;
  asset_kind: DiscoveredProviderAsset["assetKind"];
  external_asset_id_redacted: string;
  binding_state: "active" | "superseded";
  superseded_at: string | null;
  admin_actor_id: string;
  created_at: string;
}>;

export type SocialMetaBindingAuditEventRow = Readonly<{
  audit_event_id: string;
  binding_id: string;
  publication_target_id: string;
  action: "create" | "supersede" | "rebind";
  outcome: "success" | "validation_failed" | "storage_error";
  sanitized_detail: string;
  admin_actor_id: string;
  created_at: string;
}>;

export type SocialMetaAssetBindingResult = Readonly<
  | {
      ok: true;
      bindingId: string;
      publicationTargetId: string;
      discoveredAssetId: string;
      externalAssetId: string;
      displayName: string;
    }
  | { ok: false; code: string; message: string }
>;

export async function bindDiscoveredMetaAssetToPublicationTarget(input: {
  publicationTargetId: string;
  discoveredAssetId: string;
  adminActorId: string;
  config?: SocialOAuthRuntimeConfig;
}): Promise<SocialMetaAssetBindingResult> {
  const config = input.config ?? resolveSocialOAuthRuntimeConfig();
  if (!isSocialOAuthConnectConfigured(config)) {
    return {
      ok: false,
      code: "oauth_not_configured",
      message: "Meta OAuth connect is not configured or disabled.",
    };
  }

  if (!isSupabaseServiceConfigured()) {
    return {
      ok: false,
      code: "storage_unavailable",
      message: "Meta asset binding storage is not configured.",
    };
  }

  const sessionResult = await loadConnectedMetaOAuthSession(input.publicationTargetId);
  if (!sessionResult.ok) {
    return sessionResult;
  }

  const client = createServiceRoleClient();
  const { data: discoveredRow, error: discoveredError } = await client
    .from("social_meta_discovered_assets")
    .select("*")
    .eq("discovered_asset_id", input.discoveredAssetId)
    .maybeSingle();

  if (discoveredError || !discoveredRow) {
    return {
      ok: false,
      code: "discovered_asset_not_found",
      message: "Discovered asset could not be resolved.",
    };
  }

  const discovered = discoveredRow as SocialMetaDiscoveredAssetRow;

  if (sessionResult.session.session_id !== discovered.oauth_session_id) {
    return {
      ok: false,
      code: "oauth_session_mismatch",
      message: "Discovered asset session does not match the connected OAuth session.",
    };
  }

  const targetResult = await getPublicationTargetById(input.publicationTargetId);
  if (!targetResult.ok) {
    return {
      ok: false,
      code: "publication_target_not_found",
      message: targetResult.error.message,
    };
  }

  const target = targetResult.value;
  const assetKind = discovered.asset_kind;
  if (!publicationTargetTypeMatchesAssetKind(target.targetType, assetKind)) {
    return {
      ok: false,
      code: "asset_target_type_mismatch",
      message: "Discovered asset kind does not match publication target type.",
    };
  }

  if (!matchesMetaTarget(target, discovered)) {
    return { ok: false, code: "asset_identity_mismatch", message: "Choose the matching account for this destination." };
  }
  if (target.platform === "instagram") {
    const page = await resolveActiveBoundMetaPageForPublicationTarget(String(target.metadata.parentPageTargetId));
    if (!page.ok || page.pageId !== discovered.parent_external_asset_id) {
      return { ok: false, code: "parent_page_unverified", message: "Verify the linked Facebook Page first." };
    }
  }

  const assetCandidate: DiscoveredProviderAsset = {
    discoveredAssetId: input.discoveredAssetId,
    provider: "meta",
    assetKind,
    externalAssetId: discovered.external_asset_id,
    externalAssetIdRedacted: discovered.external_asset_id_redacted,
    displayName: discovered.display_name,
    displayNameRedacted: discovered.display_name_redacted,
    parentExternalAssetId: discovered.parent_external_asset_id,
    parentExternalAssetIdRedacted: discovered.parent_external_asset_id_redacted,
    publicationTargetPlatform: target.platform,
    publicationTargetType: target.targetType,
    grantsExecutionPermission: false,
    executesNothing: true,
    publishesNothing: true,
  };

  const assetErrors = validateDiscoveredProviderAsset(assetCandidate);
  if (assetErrors.length > 0) {
    return {
      ok: false,
      code: "asset_validation_failed",
      message: assetErrors.map((error) => error.message).join("; "),
    };
  }

  // One database transaction rechecks the login, discovery and destination,
  // then replaces the binding. A failure leaves the previous binding active.
  const { data: reply, error: bindError } = await client.rpc("bind_social_meta_asset", {
    p_binding_id: createMetaBindingId(),
    p_publication_target_id: input.publicationTargetId,
    p_discovered_asset_id: input.discoveredAssetId,
    p_oauth_session_id: sessionResult.session.session_id,
    p_admin_actor_id: input.adminActorId,
  });
  const result = reply as { ok?: unknown; code?: unknown; bindingId?: unknown } | null;
  if (bindError || !result) {
    return {
      ok: false,
      code: "binding_failed",
      message: "The account could not be bound. Any previous binding was kept. Refresh and check before retrying.",
    };
  }
  if (result.ok !== true || typeof result.bindingId !== "string" || !result.bindingId) {
    return {
      ok: false,
      code: typeof result.code === "string" ? result.code : "binding_failed",
      message: "The connection changed while binding. Discover assets again, then bind.",
    };
  }

  return {
    ok: true,
    bindingId: result.bindingId,
    publicationTargetId: input.publicationTargetId,
    discoveredAssetId: input.discoveredAssetId,
    externalAssetId: discovered.external_asset_id,
    displayName: discovered.display_name,
  };
}

export type ActiveBoundMetaPageResolveResult = Readonly<
  | {
      ok: true;
      pageId: string;
      sessionId: string;
      bindingId: string;
      assetKind: DiscoveredProviderAsset["assetKind"];
    }
  | { ok: false; code: string; message: string }
>;

/** Resolve only the exact Page discovered for the current Meta session. */
export async function resolveActiveBoundMetaPageForPublicationTarget(
  publicationTargetId: string,
): Promise<ActiveBoundMetaPageResolveResult> {
  const targetId = publicationTargetId.trim();
  if (!targetId) {
    return {
      ok: false,
      code: "publication_target_required",
      message: "publicationTargetId is required to resolve the bound Meta Page.",
    };
  }

  const unverified = {
    ok: false,
    code: "meta_page_unbound",
    message: "Verify the current Meta connection and bind its Page before publishing.",
  } as const;

  try {
    if (!isSupabaseServiceConfigured()) return unverified;
    const client = createServiceRoleClient();
    // The global diagnostic snapshot is capped. Query this target directly and
    // require exactly one active row, including when a service row cap applies.
    async function readActiveBinding() {
      const result = await client
        .from("social_meta_publication_target_bindings")
        .select("binding_id,publication_target_id,binding_state,superseded_at,asset_kind,oauth_session_id,discovered_asset_id", { count: "exact" })
        .eq("publication_target_id", targetId)
        .eq("binding_state", "active")
        .limit(2);

      if (result.error || result.count !== 1 || result.data?.length !== 1) return null;
      const row = result.data[0];
      if (row.publication_target_id !== targetId || row.binding_state !== "active" ||
          row.superseded_at !== null || !row.binding_id?.trim() ||
          !row.oauth_session_id?.trim() || !row.discovered_asset_id?.trim()) return null;
      return row;
    }

    const binding = await readActiveBinding();
    if (!binding) return unverified;
    if (binding.asset_kind !== "facebook_page") {
      return {
        ok: false,
        code: "meta_bound_asset_not_page",
        message: "Active Meta binding is not a Facebook Page. Organic Page publish denied.",
      };
    }

    const discovered = await client
      .from("social_meta_discovered_assets")
      .select("discovered_asset_id,provider,oauth_session_id,asset_kind,external_asset_id", { count: "exact" })
      .eq("discovered_asset_id", binding.discovered_asset_id)
      .limit(2);
    if (discovered.error || discovered.count !== 1 || discovered.data?.length !== 1) return unverified;
    const asset = discovered.data[0];
    if (asset.discovered_asset_id !== binding.discovered_asset_id ||
        asset.provider !== "meta" || asset.asset_kind !== "facebook_page" ||
        asset.oauth_session_id !== binding.oauth_session_id) return unverified;

    // A rebind or reconnect during discovery invalidates this lookup. Later
    // discovery of the same Page in this session does not replace the reference.
    const [current, connected, targetResult] = await Promise.all([
      readActiveBinding(),
      loadConnectedMetaOAuthSession(targetId),
      getPublicationTargetById(targetId),
    ]);
    if (!current || current.binding_id !== binding.binding_id ||
        current.asset_kind !== binding.asset_kind ||
        current.oauth_session_id !== binding.oauth_session_id ||
        current.discovered_asset_id !== binding.discovered_asset_id) return unverified;
    if (!connected.ok || connected.session.session_id !== binding.oauth_session_id ||
        connected.session.publication_target_id !== targetId ||
        connected.session.provider !== "meta" || connected.session.lifecycle_state !== "connected") {
      return unverified;
    }
    if (!targetResult.ok) {
      return {
        ok: false,
        code: "publication_target_not_found",
        message: "Publication target could not be resolved for bound Meta Page check.",
      };
    }

    const target = targetResult.value;
    const pageId = target.externalId;
    if (target.targetId !== targetId || target.enabled !== true || target.platform !== "facebook" ||
        target.targetType !== "facebook_page" || typeof pageId !== "string" ||
        !/^[1-9]\d{0,29}$/.test(pageId) || asset.external_asset_id !== pageId) return unverified;

    return { ok: true, pageId, sessionId: binding.oauth_session_id, bindingId: binding.binding_id, assetKind: "facebook_page" };
  } catch {
    return unverified;
  }
}

export async function loadSocialMetaBindingPersistenceSnapshot(): Promise<
  Readonly<{
    bindings: readonly SocialMetaPublicationTargetBindingRow[];
    auditEvents: readonly SocialMetaBindingAuditEventRow[];
  }>
> {
  if (!isSupabaseServiceConfigured()) {
    return { bindings: [], auditEvents: [] };
  }

  const client = createServiceRoleClient();
  const [bindings, auditEvents] = await Promise.all([
    client
      .from("social_meta_publication_target_bindings")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(200),
    client
      .from("social_meta_binding_audit_events")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(200),
  ]);

  return {
    bindings: (bindings.data ?? []) as SocialMetaPublicationTargetBindingRow[],
    auditEvents: (auditEvents.data ?? []) as SocialMetaBindingAuditEventRow[],
  };
}
