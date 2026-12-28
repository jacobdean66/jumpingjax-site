import { selectMetaSessions } from "./social-meta-session-selection";
import { isSocialCredentialStoreTestDependenciesConfigured, loadSocialCredentialSnapshot } from "../credentials/social-credential-store";
import { createServiceRoleClient, isSupabaseServiceConfigured } from "../../supabase/admin";
import {
  decryptOAuthSecret,
  hydrateOAuthEnvelope,
} from "./social-oauth-credential-envelope";
import {
  resolveSocialOAuthRuntimeConfig,
  type SocialOAuthRuntimeConfig,
} from "./social-oauth-config";
import {
  buildMetaPageVaultAccountRefId,
  buildMetaPageVaultProviderAccountId,
} from "./social-meta-oauth-client";
import type { SocialOAuthSessionRow } from "./social-oauth-service";

export type MetaAccessTokenLoadResult = Readonly<
  | {
      ok: true;
      accessToken: string;
      sessionId: string;
      credentialRefId: string;
      session: SocialOAuthSessionRow;
    }
  | { ok: false; code: string; message: string }
>;

export async function loadConnectedMetaOAuthSession(
  publicationTargetId: string,
): Promise<Readonly<{ ok: true; session: SocialOAuthSessionRow } | { ok: false; code: string; message: string }>> {
  if (!isSupabaseServiceConfigured()) {
    return {
      ok: false,
      code: "storage_unavailable",
      message: "OAuth session storage is not configured.",
    };
  }

  const unavailable = {
    ok: false,
    code: "oauth_session_not_connected",
    message: "No unique current Meta OAuth session is available for this publication target.",
  } as const;

  try {
    const client = createServiceRoleClient();
    const { data, error, count } = await client
      .from("social_oauth_sessions")
      .select("*", { count: "exact" })
      .eq("publication_target_id", publicationTargetId)
      .eq("provider", "meta")
      .eq("lifecycle_state", "connected")
      .order("updated_at", { ascending: false })
      .limit(2);

    if (error || !data || count === null || !Number.isSafeInteger(count) ||
        count < 1 || data.length !== Math.min(count, 2)) return unavailable;
    const { selected } = selectMetaSessions(data as SocialOAuthSessionRow[], count > data.length);
    const session = selected.get(publicationTargetId);
    return session ? { ok: true, session } : unavailable;
  } catch {
    return unavailable;
  }
}

export async function loadMetaAccessTokenForPublicationTarget(input: {
  publicationTargetId: string;
  config?: SocialOAuthRuntimeConfig;
}): Promise<MetaAccessTokenLoadResult> {
  const config = input.config ?? resolveSocialOAuthRuntimeConfig();
  if (!config.vaultMasterKey) {
    return {
      ok: false,
      code: "vault_key_missing",
      message: "Credential vault master key is not configured.",
    };
  }

  const sessionResult = await loadConnectedMetaOAuthSession(input.publicationTargetId);
  if (!sessionResult.ok) {
    return sessionResult;
  }

  const session = sessionResult.session;
  if (!session.access_credential_ref_id?.trim()) {
    return {
      ok: false,
      code: "credential_ref_missing",
      message: "Connected OAuth session is missing an access credential reference.",
    };
  }

  const snapshotResult = await loadSocialCredentialSnapshot();
  if (!snapshotResult.ok) {
    return {
      ok: false,
      code: "credential_snapshot_unavailable",
      message: snapshotResult.error.message,
    };
  }

  const vaultRecord = snapshotResult.value.vault_records.find(
    (record) =>
      record.credential_ref_id === session.access_credential_ref_id &&
      record.provider === "meta" &&
      record.lifecycle_phase === "active" &&
      record.revoked_at === null &&
      record.superseded_at === null,
  );

  if (!vaultRecord?.encrypted_payload_ref?.trim()) {
    return {
      ok: false,
      code: "vault_record_missing",
      message: "Active Meta vault record could not be resolved for this session.",
    };
  }

  try {
    const accessToken = decryptOAuthSecret(
      hydrateOAuthEnvelope(vaultRecord.encrypted_payload_ref),
      config.vaultMasterKey,
    );
    if (!accessToken.trim()) {
      return {
        ok: false,
        code: "token_decrypt_empty",
        message: "Decrypted Meta access token was empty.",
      };
    }

    return {
      ok: true,
      accessToken,
      sessionId: session.session_id,
      credentialRefId: session.access_credential_ref_id,
      session,
    };
  } catch {
    return {
      ok: false,
      code: "token_decrypt_failed",
      message: "Meta access token could not be decrypted.",
    };
  }
}

export type MetaPageAccessTokenLoadResult = Readonly<
  | {
      ok: true;
      accessToken: string;
      credentialRefId: string;
      pageId: string;
    }
  | { ok: false; code: string; message: string }
>;

// A global snapshot may omit an active credential or a revocation. Read only
// the requested identity and require exact cardinality even under a row cap.
async function verifiedPageCredential(target: string, providerId: string, accountId: string) {
  const injected = isSocialCredentialStoreTestDependenciesConfigured();
  const snapshot = injected ? await loadSocialCredentialSnapshot() : null;
  if (injected && !snapshot?.ok) return null;
  const seed = snapshot?.ok ? snapshot.value : null;
  const client = seed ? null : createServiceRoleClient();
  const result = client
    ? await client.from("social_credential_vault_records")
        .select("*", { count: "exact" }).eq("provider", "meta").eq("credential_kind", "page_access_ref")
        .eq("publication_target_id", target).eq("provider_account_id", providerId)
        .eq("account_ref_id", accountId).eq("lifecycle_phase", "active").limit(2)
    : null;
  if (result && (result.error || result.count !== 1)) return null;
  const rows = seed ? seed.vault_records.filter(r => r.provider === "meta" &&
    r.credential_kind === "page_access_ref" && r.publication_target_id === target &&
    r.provider_account_id === providerId && r.account_ref_id === accountId && r.lifecycle_phase === "active")
    : result?.data;
  if (rows?.length !== 1) return null;
  const row = rows[0];
  const ref = row.credential_ref_id;
  if (!ref?.trim() || row.revoked_at !== null || row.superseded_at !== null ||
      row.key_version !== "vault-master-v1") return null;
  const [states, events] = client ? await Promise.all([
    client.from("social_credential_lifecycle_states").select("*", { count: "exact" })
      .eq("credential_ref_id", ref).limit(2),
    client.from("social_credential_audit_events").select("audit_event_id", { count: "exact" })
      .eq("credential_ref_id", ref).eq("action", "create").eq("outcome", "success").limit(2),
  ]) : [null, null];
  if (states && (states.error || states.count !== 1 || events?.error || events?.count !== 1)) return null;
  const lifecycle = seed ? seed.lifecycle_states.filter(r => r.credential_ref_id === ref) : states?.data;
  const audits = seed ? seed.audit_events.filter(r => r.credential_ref_id === ref &&
    r.action === "create" && r.outcome === "success") : events?.data;
  if (lifecycle?.length !== 1 || audits?.length !== 1) return null;
  const state = lifecycle[0];
  if (state.provider !== "meta" || state.account_ref_id !== accountId ||
      state.authorization_state !== "authorized_reference" || state.lifecycle_phase !== "active" ||
      state.revoked_at !== null || (state.expires_at !== null && !(Date.parse(state.expires_at) > Date.now()))) return null;
  return row;
}

/**
 * Load a vaulted Meta Page access token for a publication target + page id.
 * Token is returned only to server callers; never serialize into API/UI payloads.
 */
export async function loadMetaPageAccessTokenForPublicationTarget(input: {
  publicationTargetId: string;
  pageId: string;
  sessionId: string;
  config?: SocialOAuthRuntimeConfig;
}): Promise<MetaPageAccessTokenLoadResult> {
  const config = input.config ?? resolveSocialOAuthRuntimeConfig();
  if (!config.vaultMasterKey) {
    return {
      ok: false,
      code: "vault_key_missing",
      message: "Credential vault master key is not configured.",
    };
  }

  const pageId = input.pageId.trim();
  if (!pageId) {
    return {
      ok: false,
      code: "page_id_required",
      message: "pageId is required to load a Meta Page access token.",
    };
  }

  const accountRefId = buildMetaPageVaultAccountRefId(pageId);
  const providerAccountId = buildMetaPageVaultProviderAccountId(
    input.publicationTargetId,
    pageId,
  );
  const vaultRecord = await verifiedPageCredential(input.publicationTargetId, providerAccountId, accountRefId)
    .catch(() => null);
  if (!vaultRecord?.encrypted_payload_ref?.trim()) {
    return {
      ok: false,
      code: "page_access_vault_missing",
      message:
        "No active vaulted Meta Page access token exists for this publication target and page.",
    };
  }

  try {
    const payload = decryptOAuthSecret(
      hydrateOAuthEnvelope(vaultRecord.encrypted_payload_ref),
      config.vaultMasterKey,
    );
    const data = JSON.parse(payload);
    if (!input.sessionId?.trim() || data?.version !== 2 || data.sessionId !== input.sessionId ||
        data.pageId !== pageId || data.publicationTargetId !== input.publicationTargetId ||
        data.credentialRefId !== vaultRecord.credential_ref_id || typeof data.accessToken !== "string") {
      return { ok: false, code: "page_token_session_mismatch", message: "Discover assets for the current Page login again." };
    }
    const accessToken: string = data.accessToken;
    if (!accessToken.trim()) {
      return {
        ok: false,
        code: "token_decrypt_empty",
        message: "Decrypted Meta Page access token was empty.",
      };
    }

    return {
      ok: true,
      accessToken,
      credentialRefId: vaultRecord.credential_ref_id,
      pageId,
    };
  } catch {
    return {
      ok: false,
      code: "token_decrypt_failed",
      message: "Page access could not be verified. Discover assets for the current login again.",
    };
  }
}

/** Metadata-only readiness: active page_access_ref count for a target (never tokens). */
export async function countActiveMetaPageAccessVaultRecords(
  publicationTargetId: string,
): Promise<number> {
  const snapshotResult = await loadSocialCredentialSnapshot();
  if (!snapshotResult.ok) return 0;
  return snapshotResult.value.vault_records.filter(
    (record) =>
      record.provider === "meta" &&
      record.credential_kind === "page_access_ref" &&
      record.publication_target_id === publicationTargetId &&
      record.lifecycle_phase === "active" &&
      record.revoked_at === null &&
      record.superseded_at === null,
  ).length;
}
