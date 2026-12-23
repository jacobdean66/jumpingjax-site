import { NextRequest, NextResponse } from "next/server";
import { getPublicHomepagePhoto } from "@/lib/admin/homepage-photo-store";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };

export async function GET(req: NextRequest) {
  try {
    const image = await getPublicHomepagePhoto(req.nextUrl.searchParams.get("v"));
    if (image) return new NextResponse(await image.arrayBuffer(), { headers: { ...headers, "Content-Type": "image/jpeg" } });
  } catch { /* Fail closed; only the approved current photo is public. */ }
  return new NextResponse(null, { status: 404, headers });
}
