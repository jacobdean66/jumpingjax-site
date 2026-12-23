import { createHash } from "node:crypto";
import { createServiceRoleClient } from "../supabase/admin";
import { verifyAdminSessionValue, type AdminDeliveryAuthResult } from "./delivery-auth";

async function blocked(value: string, revoke: boolean): Promise<boolean> {
  const digest = createHash("sha256").update(value).digest("hex");
  const { data, error } = await createServiceRoleClient().rpc("admin_session_blocked", {
    p_digest: digest, p_revoke: revoke,
  });
  if (error || typeof data !== "boolean") throw new Error("Session registry unavailable");
  return data;
}

export async function activeAdmin(value?: string): Promise<AdminDeliveryAuthResult> {
  const auth = verifyAdminSessionValue(value);
  if (!auth.ok || !value) return auth;
  try {
    if (!(await blocked(value, false))) return auth;
  } catch {
    return { ok: false, reason: "missing_config" };
  }
  return { ok: false, reason: "invalid_token" };
}

export async function revokeAdmin(value?: string): Promise<boolean> {
  if (!value || !verifyAdminSessionValue(value).ok) return true;
  try {
    return await blocked(value, true);
  } catch {
    return false;
  }
}
