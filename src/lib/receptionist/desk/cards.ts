import "server-only";
import { createServiceRoleClient } from "@/lib/supabase/admin";
import { cardResult, type Memory } from "./model";

// Optional service-role projection supplied by the shared profile feature.
export async function customerCards(contact: {
  phone: string | null;
  email: string | null;
}): Promise<Memory["cards"]> {
  if (!contact.phone && !contact.email) return [];
  const { data, error } = await createServiceRoleClient().rpc(
    "receptionist_customer_cards",
    { p: contact.phone, e: contact.email },
  );
  if (error?.code === "PGRST202") return [];
  if (error) throw Error("Customer card lookup unavailable");
  return cardResult.parse(data);
}
