import "server-only";
import { RENTALS } from "@/data/rentals";
import { createServiceRoleClient } from "@/lib/supabase/admin";

export type InventoryEvidence = {
  status: "observed" | "unavailable";
  observedAt: string;
  revision: string | null;
  catalogPolicy?: "approved-inventory-only";
  databaseRows?: number;
  approvedCount?: number;
  deletedCount?: number;
  staticOnlyCount?: number;
  item?: { slug: string; state: "approved" | "hidden" | "deleted" | "absent" };
};

export function isInventoryRemovalQuestion(question: string): boolean {
  return /\b(?:inventory|inflatable|rentals?|catalog)\b/i.test(question) &&
    /\b(?:delet\w*|remov\w*|hid\w*|still\s+(?:show\w*|appear\w*|visible)|outdated)\b/i.test(question);
}

export async function readInventoryEvidence(question: string): Promise<InventoryEvidence> {
  const base = { observedAt: new Date().toISOString(), revision: process.env.VERCEL_GIT_COMMIT_SHA ?? null };
  try {
    const result = await createServiceRoleClient()
      .from("rental_inventory_items")
      .select("slug, source, is_active, public_visible", { count: "exact" })
      .range(0, 999);
    if (result.error || result.count === null || result.count > 1000 ||
        !result.data || result.data.length !== result.count) throw result.error ?? new Error("Incomplete inventory read");
    const rows = result.data as Array<{slug:string;source:string;is_active:boolean;public_visible:boolean}>;
    const slug = /\/rentals\/[a-z-]+\/([a-z0-9-]+)/i.exec(question)?.[1]?.toLowerCase();
    const found = slug ? rows.find((row) => row.slug === slug) : undefined;
    const known = new Set(rows.map((row) => row.slug));
    return {
      ...base,
      status: "observed",
      catalogPolicy: "approved-inventory-only",
      databaseRows: rows.length,
      approvedCount: rows.filter((row) => row.is_active && row.public_visible).length,
      deletedCount: rows.filter((row) => row.source === "admin-deleted").length,
      staticOnlyCount: RENTALS.filter((row) => !known.has(row.slug)).length,
      ...(slug ? { item: { slug, state: !found ? "absent" : found.source === "admin-deleted" ? "deleted" :
        found.is_active && found.public_visible ? "approved" : "hidden" } as const } : {}),
    };
  } catch (error) {
    console.error("[permanent-agent] inventory evidence unavailable", error);
    return { ...base, status: "unavailable" };
  }
}
