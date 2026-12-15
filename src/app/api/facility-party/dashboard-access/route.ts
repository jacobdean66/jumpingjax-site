import { after } from "next/server";
import { createHash } from "node:crypto";
import { z } from "zod";
import { verifyAdminAccess } from "@/lib/admin/session";
import { createServiceRoleClient } from "@/lib/supabase/admin";
import { sendDurableBookingEmail } from "@/lib/bookings/durable-email";
import { privateJson, validateOwnerPost } from "@/lib/security/request-guard";
import { buildHostGuestListUrl } from "@/lib/facility-parties/host-guest-list";
import { resolveEmailSiteUrl } from "@/lib/site-url";
import { rateLimit } from "@/lib/rate-limit";

const input = z.union([
  z.object({ booking: z.string().uuid() }).strict(),
  z
    .object({
      email: z.string().trim().email().max(254),
      date: z.string().date(),
    })
    .strict(),
]);
async function deliver(request: z.infer<typeof input>) {
  const db = createServiceRoleClient();
  const query = db
    .from("facility_bookings")
    .select("id,email")
    .in("status", ["pending", "confirmed", "approved"])
    .gte("end_time", new Date().toISOString());
  const { data, error } = await (
    "booking" in request
      ? query.eq("id", request.booking)
      : query
          .eq("readable_date", request.date)
          .ilike("email", request.email.replace(/[\\%_]/g, "\\$&"))
  ).limit(5);
  if (error) throw Error("lookup failed");
  if (!data?.length) return false;
  for (const row of data) {
    if (
      !row.email ||
      ("email" in request &&
        request.email.toLowerCase() !== row.email.trim().toLowerCase())
    )
      return false;
    const url = buildHostGuestListUrl(resolveEmailSiteUrl(), row.id);
    const recipient = createHash("sha256")
      .update(row.email)
      .digest("hex")
      .slice(0, 16);
    const result = await sendDurableBookingEmail({
      supabase: db,
      kind: "facility",
      bookingId: row.id,
      purpose: "host_guest_list_link",
      to: row.email,
      messageKey:
        "host-dashboard-" +
        row.id +
        "-" +
        recipient +
        "-" +
        Math.floor(Date.now() / 300000),
      subject: "Your private Jumping Jax party dashboard",
      text:
        "Open your dashboard and guest list. Bookmark this link and keep it private. Share only the guest invitation.\n\n" +
        url,
    });
    if (result.error) throw Error("delivery failed");
  }
  return true;
}
export async function POST(req: Request) {
  const reject =
    validateOwnerPost(req) ??
    rateLimit(req, {
      scope: "host-dashboard-access",
      limit: 8,
      windowMs: 3600000,
    });
  if (reject) return reject;
  if (Number(req.headers.get("content-length")) > 1024)
    return privateJson({ error: "Request too large." }, 413);
  const parsed = input.safeParse(await req.json().catch(() => null));
  if (!parsed.success)
    return privateJson({ error: "Please check your details." }, 400);
  const details = parsed.data;
  if ("booking" in details) {
    const auth = await verifyAdminAccess();
    if (!auth.ok) return privateJson({ error: "Staff sign-in required." }, 401);
    try {
      return (await deliver(details))
        ? privateJson({ ok: true })
        : privateJson({ error: "Check the host email and party status." }, 409);
    } catch {
      return privateJson(
        { error: "Could not send the host link. Try again." },
        503,
      );
    }
  }
  after(async () => {
    try {
      await deliver(details);
    } catch {
      console.error("[host-dashboard] recovery delivery failed");
    }
  });
  return privateJson({ ok: true }, 202);
}
