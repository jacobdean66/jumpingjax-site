import { verifyAdminAccess } from "@/lib/admin/session";
import { createServiceRoleClient } from "@/lib/supabase/admin";
import { Directory } from "./Customers";
export const dynamic = "force-dynamic";
export default async function Customers() {
  const auth = await verifyAdminAccess();
  if (!auth.ok || auth.identity.readOnly) return null;
  let rows;
  try {
    const { data } = await createServiceRoleClient()
      .from("jjx_customers")
      .select("id,name,phone,email,preference,updated_at")
      .order("updated_at", { ascending: false })
      .limit(50)
      .throwOnError();
    rows = data;
  } catch {
    return (
      <p className="warn">
        Customer directory unavailable. Please try again later.
      </p>
    );
  }
  return <Directory initial={rows} />;
}
