import { revalidatePath } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { verifyAdminOwnerAccess } from "@/lib/admin/session";
import { syncCurrentRentalInventory } from "@/lib/admin/inventory";

export async function POST(req: NextRequest) {
  const formData = await req.formData();
  const token = String(formData.get("token") ?? "");
  const auth = await verifyAdminOwnerAccess();

  if (!auth.ok) {
    return NextResponse.json({ error: "Invalid admin token" }, { status: 401 });
  }

  try {
    const count = await syncCurrentRentalInventory();
    revalidatePath("/admin/inventory");
    revalidatePath("/rentals");
    revalidatePath("/rentals/[category]", "page");
    revalidatePath("/rentals/[category]/[slug]", "page");
    revalidatePath("/booking");
    revalidatePath("/sitemap.xml");
    return NextResponse.redirect(
      new URL(
        `/admin/inventory?token=${encodeURIComponent(token)}&message=${encodeURIComponent(`Synced ${count} rental items`)}`,
        req.url,
      ),
      { status: 303 },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Inventory sync failed";
    return NextResponse.redirect(
      new URL(
        `/admin/inventory?token=${encodeURIComponent(token)}&error=${encodeURIComponent(message)}`,
        req.url,
      ),
      { status: 303 },
    );
  }
}
