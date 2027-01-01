import type { MobileIdentity } from "./access";

export type PushDevice = { token: string; bundleId: string; environment: "development" | "production"; appVersion: string };

const BUNDLES = /^com\.jumpingjax(llc)?\.[a-z0-9.-]{1,120}$/;

export function parsePushDevice(body: unknown): PushDevice | null {
  if (!body || typeof body !== "object") return null;
  const { token, bundleId, environment, appVersion, platform } = body as Record<string, unknown>;
  if (platform !== "ios" || typeof token !== "string" || !/^[0-9a-f]{64,200}$/.test(token)) return null;
  if (typeof bundleId !== "string" || !BUNDLES.test(bundleId)) return null;
  if (environment !== "development" && environment !== "production") return null;
  if (typeof appVersion !== "string" || appVersion.length > 40) return null;
  return { token, bundleId, environment, appVersion };
}

/** A phone has one owner: registering moves it to whoever is signed in now. */
export function pushDeviceRow(device: PushDevice, identity: MobileIdentity) {
  return {
    token: device.token, bundle_id: device.bundleId, environment: device.environment, app_version: device.appVersion,
    owner_id: identity.id, owner_role: identity.role, updated_at: new Date().toISOString(),
  };
}
