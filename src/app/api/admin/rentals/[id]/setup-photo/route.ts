import { verifyAdminAccess } from "@/lib/admin/session";
import { rateLimit } from "@/lib/rate-limit";
import { SETUP_PHOTO_BUCKET, setupPhotoPath } from "@/lib/rentals/setup-photo-server";
import { createServiceRoleClient } from "@/lib/supabase/admin";

const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };

export async function GET(req: Request, context: { params: Promise<{ id: string }> }) {
  const limited = rateLimit(req, { scope: "admin-rental-setup-photo", limit: 60, windowMs: 60_000 });
  if (limited) return limited;
  const auth = await verifyAdminAccess();
  if (!auth.ok) return new Response("Staff sign-in required.", { status: auth.reason === "missing_config" ? 503 : 401, headers });

  const path = setupPhotoPath((await context.params).id);
  if (!path) return new Response("Rental not found.", { status: 404, headers });
  const db = createServiceRoleClient();
  const { data, error } = await db.storage.from(SETUP_PHOTO_BUCKET).download(path);
  if (error || !data) {
    const notFound = !error || ("statusCode" in error && String(error.statusCode) === "404");
    return new Response(notFound ? "No setup photo was attached to this rental." : "The setup photo is unavailable. Try again later.", {
      status: notFound ? 404 : 503,
      headers,
    });
  }

  return new Response(data, { headers: { ...headers, "Content-Type": "image/jpeg", "Content-Disposition": 'inline; filename="rental-setup.jpg"', "Content-Security-Policy": "default-src 'none'; sandbox" } });
}
