import { driverId } from "@/lib/admin/driver-auth";
import { loadActiveDriverMobileSession } from "@/lib/admin/driver-location";
import { verifyAdminAccess } from "@/lib/admin/session";
import { createServiceRoleClient } from "@/lib/supabase/admin";
import { authorizeMobile, type MobileAuth, type MobilePermission } from "./access";

// Only individually provisioned accounts are eligible for mobile grants.
async function activeDriver(id: string, name: string) {
  if (driverId(name) !== id) return false;
  const { data, error } = await createServiceRoleClient().from("driver_login_accounts")
    .select("is_active").eq("display_name", name).maybeSingle<{ is_active: boolean }>();
  if (error) throw new Error(error.message);
  return data?.is_active === true;
}

/** Use at the top of every route the iOS apps call. */
export function requireMobile(request: Request, permission: MobilePermission | null = null): Promise<MobileAuth> {
  return authorizeMobile(request, permission, {
    staffCookie: async () => {
      const auth = await verifyAdminAccess();
      if (!auth.ok) return null;
      const { id, name } = auth.identity;
      if (id.startsWith("driver:") && !(await activeDriver(id, name))) return null;
      return auth.identity;
    },
    staffAccount: async (id) => {
      const { data, error } = await createServiceRoleClient().from("admin_staff_users")
        .select("role, is_active").eq("id", id).maybeSingle<{ role: "owner" | "employee"; is_active: boolean }>();
      if (error) throw new Error(error.message);
      if (!data) return { role: "employee", active: false };
      return { role: data.role, active: data.is_active };
    },
    driverSession: async (token) => {
      const session = await loadActiveDriverMobileSession(token);
      return session && await activeDriver(session.driver_id, session.driver_name) ? { id: session.driver_id, name: session.driver_name } : null;
    },
  });
}
