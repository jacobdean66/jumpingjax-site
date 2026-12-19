import { createServiceRoleClient } from "@/lib/supabase/admin";

export async function albumPrintSetting(id: string) {
  const { data } = await createServiceRoleClient()
    .from("party_memory_albums")
    .select("enabled")
    .eq("booking_id", id)
    .maybeSingle();
  return { id, enabled: data?.enabled === true };
}
