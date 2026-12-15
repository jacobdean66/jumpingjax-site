import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

// A failed review only applies to the reservation and design actually inspected.
// A changed booking is checked again on its next render.
export async function savedReleaseBlocked(
  db: SupabaseClient,
  id: string,
  invitation: unknown,
  original: object,
) {
  if (
    !invitation ||
    typeof invitation !== "object" ||
    !("studioRevision" in invitation)
  )
    return false;
  const hash = (value: unknown) =>
    createHash("sha256").update(JSON.stringify(value)).digest("hex");
  const result = await db
    .from("invitation_design_library")
    .select("inspection")
    .eq("booking_id", id)
    .eq("kind", "version")
    .eq("inspection->>revision", hash(invitation))
    .eq("inspection->>facts", hash(original))
    .order("updated_at", { ascending: false })
    .limit(1);
  if (result.error) throw Error("Unable to check saved inspection.");
  return Boolean(result.data?.[0]?.inspection?.errors?.length);
}
