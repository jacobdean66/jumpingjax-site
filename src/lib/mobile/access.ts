import type { AdminIdentity } from "../admin/delivery-auth";

/** What each role may do in the iOS apps. The apps read this from /api/mobile/me. */
const GRANTS = {
  owner: ["view.dashboard", "view.reception", "view.schedule", "view.parties", "view.rentals", "view.payments", "view.marketing", "view.agents", "view.routes",
    "edit.bookings", "edit.payments", "edit.marketing", "edit.agents", "edit.deliveries", "edit.staff"],
  employee: ["view.dashboard", "view.reception", "view.schedule", "view.parties", "view.rentals", "edit.bookings"],
  driver: ["view.routes", "edit.deliveries"],
} as const;

export type MobileRole = keyof typeof GRANTS;
export type MobilePermission = (typeof GRANTS)["owner"][number];
export type MobileIdentity = { id: string; name: string; role: MobileRole; readOnly: boolean };
export type MobileAuth = { ok: true; identity: MobileIdentity } | { ok: false; status: 401 | 403 };

export type MobileAuthSources = {
  /** The verified staff cookie, or null. */
  staffCookie: () => Promise<AdminIdentity | null>;
  /** The current account row. Null when the account exists only in settings. */
  staffAccount: (id: string) => Promise<{ role: "owner" | "employee"; active: boolean } | null>;
  driverSession: (token: string) => Promise<{ id: string; name: string } | null>;
};

export function permissionsFor(identity: MobileIdentity): MobilePermission[] {
  const granted: readonly MobilePermission[] = GRANTS[identity.role];
  return granted.filter((permission) => !identity.readOnly || permission.startsWith("view."));
}

export function bearerToken(request: Request): string {
  const header = request.headers.get("authorization") ?? "";
  return header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "";
}

/**
 * Identifies the caller and checks one permission. Staff cookies last 12 hours
 * and cannot be revoked, so the account is looked up again here: a disabled or
 * demoted person loses access immediately instead of when the cookie ends.
 */
export async function authorizeMobile(request: Request, permission: MobilePermission | null, sources: MobileAuthSources): Promise<MobileAuth> {
  const identity = await identify(request, sources);
  if (!identity) return { ok: false, status: 401 };
  if (permission && !permissionsFor(identity).includes(permission)) return { ok: false, status: 403 };
  return { ok: true, identity };
}

async function identify(request: Request, sources: MobileAuthSources): Promise<MobileIdentity | null> {
  const token = bearerToken(request);
  if (request.headers.has("authorization") && !token) return null;
  if (token) {
    const driver = await sources.driverSession(token);
    return driver ? { id: driver.id, name: driver.name, role: "driver", readOnly: false } : null;
  }
  const cookie = await sources.staffCookie();
  if (!cookie) return null;
  const readOnly = cookie.readOnly === true;
  // Driver web sessions are signed as employees with this prefix.
  if (cookie.id.startsWith("driver:")) return { id: cookie.id, name: cookie.name, role: "driver", readOnly };
  const account = await sources.staffAccount(cookie.id);
  if (account && !account.active) return null;
  const demoted = account?.role === "employee";
  return { id: cookie.id, name: cookie.name, role: demoted ? "employee" : cookie.role, readOnly };
}

/** Only pass current server-loaded assignments. Never trust resource fields from a request. */
export function authorizeAssignedResource(
  auth: MobileAuth, permission: MobilePermission, businessId: string,
  resource: { businessId: string; assignedUserId: string | null } | null,
): MobileAuth {
  if (!auth.ok) return auth;
  if (!businessId || !resource || resource.businessId !== businessId || !resource.assignedUserId
      || resource.assignedUserId !== auth.identity.id || !permissionsFor(auth.identity).includes(permission)) {
    return { ok: false, status: 403 };
  }
  return auth;
}
