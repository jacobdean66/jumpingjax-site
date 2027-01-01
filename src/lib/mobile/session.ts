import { loadActiveDriverMobileSession } from "@/lib/admin/driver-location";
import { verifyAdminAccess } from "@/lib/admin/session";
import { createServiceRoleClient } from "@/lib/supabase/admin";
import { authorizeMobile, type MobileAuth, type MobilePermission } from "./access";

/** Use at the top of every route the iOS apps call. */
export function requireMobile(request: Request, permission: MobilePermission | null = null): Promise<MobileAuth> {
  return authorizeMobile(request, permission, {
    staffCookie: async () => {
      const auth = await verifyAdminAccess();
      return auth.ok ? auth.identity : null;
    },
    staffAccount: async (id) => {
      const { data, error } = await createServiceRoleClient().from("admin_staff_users")
        .select("role, is_active").eq("id", id).maybeSingle<{ role: "owner" | "employee"; is_active: boolean }>();
      if (error) throw new Error(error.message);
      return data ? { role: data.role, active: data.is_active } : null;
    },
    driverSession: async (token) => {
      const session = await loadActiveDriverMobileSession(token);
      return session ? { id: session.driver_id, name: session.driver_name } : null;
    },
  });
}
