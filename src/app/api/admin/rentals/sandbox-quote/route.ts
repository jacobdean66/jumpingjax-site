import { NextRequest, NextResponse } from "next/server";
import { verifyAdminOwnerAccess } from "@/lib/admin/session";
import { prepareRentalBooking } from "@/lib/rental-agreements/prepare-booking";
import { sandboxQuote } from "@/lib/rental-agreements/sandbox-quote";
import { loadWebsiteRentals } from "@/lib/rentals/public-catalog";

const headers = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" };

// Owner-only and read-only: prices an example cart and saves nothing.
export async function POST(req: NextRequest) {
  if (req.headers.get("origin") !== req.nextUrl.origin || !req.headers.get("content-type")?.toLowerCase().startsWith("application/json") ||
      !(await verifyAdminOwnerAccess()).ok) {
    return NextResponse.json({ error: "Owner access required." }, { status: 403, headers });
  }
  let body: unknown = null;
  try { body = await req.json(); } catch {}
  const reply = await sandboxQuote(body, { prepare: prepareRentalBooking, loadCatalog: loadWebsiteRentals });
  return NextResponse.json(reply.body, { status: reply.status, headers });
}
