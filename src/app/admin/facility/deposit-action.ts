"use server";

import { revalidatePath } from "next/cache";
import { verifyAdminAccess } from "@/lib/admin/session";
import { createServiceRoleClient } from "@/lib/supabase/admin";

export async function saveDepositStatus(id: string, value: boolean | null) {
  const auth = await verifyAdminAccess();
  if (!auth.ok) return "Sign in again to edit deposits.";
  if (typeof id !== "string" || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id)
      || (value !== null && typeof value !== "boolean")) return "Invalid booking or deposit status.";

  const { data, error } = await createServiceRoleClient()
    .from("facility_bookings")
    .update({ deposit_paid_override: value })
    .eq("id", id)
    .select("id")
    .single();
  if (error || !data) return "Could not save the deposit status. Refresh and try again.";

  revalidatePath("/admin/facility");
  revalidatePath("/admin/front-desk/deposits");
  revalidatePath("/admin/front-desk/invitations");
  revalidatePath("/admin/tasks");
  return null;
}
