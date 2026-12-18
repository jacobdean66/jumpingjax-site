import "server-only";
import { createServiceRoleClient } from "@/lib/supabase/admin";
import { cardResult, profile, type Memory } from "./model";

// Only expose fields allowed by the staff card projection.
export async function customerCards(contact: {
  phone: string | null;
  email: string | null;
}): Promise<Memory["cards"]> {
  if (!contact.phone && !contact.email) return [];
  const { data, error } = await createServiceRoleClient().rpc(
    "receptionist_customer_cards",
    { p: contact.phone, e: contact.email },
  );
  if (error) throw Error("Customer card lookup unavailable");
  return cardResult.parse(data);
}

// A signed website receipt can seed an empty directory entry. Never update an
// existing profile from caller input or copy an event address into a home address.
export async function seedBookingCard(
  event: import("zod").infer<typeof import("./model").session>,
) {
  if (!event.booking_id || !event.kind || (!event.phone && !event.email))
    return;
  const db = createServiceRoleClient();
  const facility = event.kind === "facility";
  const { data } = await db
    .from(facility ? "facility_bookings" : "bookings")
    .select(
      facility
        ? "name:customer_name,phone,email"
        : "name:customer_name,phone:customer_phone,email:customer_email",
    )
    .eq("id", event.booking_id)
    .maybeSingle()
    .throwOnError();
  if (!data) return;
  const parsed = profile.safeParse({
    name: data.name,
    phone: data.phone || "",
    email: data.email || "",
    preference: "Ask first",
    notes: "",
    address: "",
  });
  if (!parsed.success) return;
  const customer = parsed.data;
  if (!(
    (customer.email && customer.email === event.email) ||
    (customer.phone && customer.phone === event.phone)
  ))
    return;
  if ((await customerCards(customer)).length) return;
  const { error } = await db
    .from("jjx_customers")
    .insert({ ...customer, updated_by: "Receptionist booking" });
  if (error && error.code !== "23505") throw error;
}
