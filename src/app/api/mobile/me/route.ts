import { NextResponse } from "next/server";
import { permissionsFor } from "@/lib/mobile/access";
import { requireMobile } from "@/lib/mobile/session";

export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  const auth = await requireMobile(request);
  if (!auth.ok) return NextResponse.json({ error: "Unauthorized" }, { status: auth.status, headers });
  return NextResponse.json({ identity: auth.identity, permissions: permissionsFor(auth.identity) }, { headers });
}
