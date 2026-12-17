import { partyRange } from "@/lib/facility-parties/printed-party";
import { createServiceRoleClient } from "@/lib/supabase/admin";
import { rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";
const headers = {
  "Cache-Control": "private, no-store",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow",
};

export async function GET(
  request: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  const limited = rateLimit(request, {
    scope: "printed-party",
    limit: 60,
    windowMs: 60000,
  });
  if (limited) return limited;
  const range = partyRange((await params).slug);
  const unavailable = new Response(
    "This party link is unavailable or has expired.",
    { status: 404, headers },
  );
  if (!range) return unavailable;
  const { data, error } = await createServiceRoleClient()
    .from("facility_bookings")
    .select("id")
    .gte("id", range.low)
    .lte("id", range.high)
    .in("status", ["approved", "confirmed"])
    .gt("end_time", new Date(Date.now() - 86400000).toISOString())
    .limit(10);
  if (error)
    return new Response("Please try again shortly.", { status: 503, headers });
  const booking = data?.find((row) => range.matches(row.id));
  if (!booking) return unavailable;
  // The printed URL never grants access. The destination checks the RSVP cookie.
  return new Response(null, {
    status: 307,
    headers: {
      ...headers,
      Location: `/facility-party-check-in?booking=${booking.id}#guest-list`,
    },
  });
}
