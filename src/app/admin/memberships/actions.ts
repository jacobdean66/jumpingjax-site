"use server";
import { verifyAdminOwnerAccess } from "@/lib/admin/session";
import { createServiceRoleClient } from "@/lib/supabase/admin";
import { valid, type Fields } from "./model";
export async function saveCard(id: string, fields: Fields, revision: number) {
  if (!(await verifyAdminOwnerAccess()).ok)
    return "Sign in again as the owner.";
  if (!valid(id, fields) || !Number.isSafeInteger(revision) || revision < 0)
    return "Check the values and try again.";
  const db = createServiceRoleClient().from("membership_planner_cards");
  const result = await (
    revision === 0
      ? db.insert({ id, fields })
      : db
          .update({
            fields,
            revision: revision + 1,
            updated_at: new Date().toISOString(),
          })
          .eq("id", id)
          .eq("revision", revision)
  )
    .select("revision")
    .maybeSingle();
  if (result.error && result.error.code !== "23505")
    return "Could not save this draft. Try again.";
  if (!result.data)
    return "This idea changed on another device. Copy your edits and reload before saving.";
  return result.data.revision as number;
}
