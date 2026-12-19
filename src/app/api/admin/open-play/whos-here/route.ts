import { NextResponse } from "next/server";
import { businessDayYmdFromInstant } from "@/lib/open-play/business-day";
import { getOpenPlayDailyReport } from "@/lib/open-play/report-service";
import { publicSafeError, requireStaffAuth } from "@/lib/open-play/staff-auth";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireStaffAuth();
  if (!auth.ok) return auth.response;
  const today = businessDayYmdFromInstant(new Date());
  try {
    const report = await getOpenPlayDailyReport(today);
    return NextResponse.json({ ok: true, report }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return publicSafeError("report_unavailable", 503, "Unable to load current attendance.");
  }
}
