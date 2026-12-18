import { verifyAdminOwnerAccess } from "@/lib/admin/session";
import { createServiceRoleClient } from "@/lib/supabase/admin";
import {
  AdminAuthError,
  AdminHeader,
  AdminNav,
  AdminShell,
} from "../_components";
import Planner from "./Planner";
export const dynamic = "force-dynamic";
export default async function Memberships() {
  const auth = await verifyAdminOwnerAccess();
  if (!auth.ok) return <AdminAuthError reason={auth.reason} />;
  const db = createServiceRoleClient();
  const [draft, stats] = await Promise.all([
    db.from("membership_planner_cards").select("id,fields,revision"),
    db.rpc("membership_planner_attendance"),
  ]);
  return (
    <AdminShell>
      <AdminHeader eyebrow="Marketing" title="Memberships" />
      <AdminNav token="" role={auth.role} active="memberships" />
      {draft.error ? (
        <p role="alert">
          Your membership drafts could not be loaded. Refresh to try again.
        </p>
      ) : (
        <Planner
          saved={Object.fromEntries(draft.data.map((row) => [row.id, row]))}
          months={stats.error ? null : stats.data}
        />
      )}
    </AdminShell>
  );
}
