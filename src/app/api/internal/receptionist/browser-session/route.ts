import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { ADMIN_SESSION_COOKIE, createAdminSessionValue } from "@/lib/admin/delivery-auth";
import { createServiceRoleClient } from "@/lib/supabase/admin";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const reply = (status: number, body: unknown) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
  const shared = process.env.COMMAND_CENTER_JAX_TOKEN?.trim();
  if (!shared) return reply(503, { error: "Private browser connection is not configured." });
  const token = createHmac("sha256", shared).update("jumpingjax-receptionist-browser-v1").digest("base64url");
  const hash = (value: string) => createHash("sha256").update(value).digest();
  if (!timingSafeEqual(hash(request.headers.get("authorization") ?? ""), hash("Bearer " + token))) return reply(401, { error: "Browser authorization required." });
  try {
    const { data: owner, error } = await createServiceRoleClient().from("admin_staff_users")
      .select("id,username,display_name,role,is_active").eq("id", "owner").maybeSingle();
    if (error || !owner || owner.is_active !== true || owner.role !== "owner") return reply(403, { error: "An active owner account is required." });
    const { data: settings, error: settingsError } = await createServiceRoleClient().from("agent_manager_settings")
      .select("emergency_stop").eq("singleton", true).single();
    if (settingsError || settings?.emergency_stop !== false) return reply(503, { error: "The agent emergency stop is active or could not be verified." });
    const input = await request.json().catch(() => ({}));
    if (input?.action === "check") return reply(200, { allowed: true, readOnly: true });
    const expires = Date.now() + 30 * 60 * 1000;
    const value = createAdminSessionValue({ id: owner.id, username: owner.username, name: "Receptionist browser", role: "owner", readOnly: true, agentExpiresAt: expires });
    if (!value) return reply(503, { error: "Browser signing is unavailable." });
    return reply(200, { cookie: { name: ADMIN_SESSION_COOKIE, value, domain: "jumpingjaxllc.com", path: "/", httpOnly: true, secure: true, sameSite: "Strict", expires: Math.floor(expires / 1000) }, readOnly: true, expires });
  } catch {
    return reply(503, { error: "The owner browser session could not be established." });
  }
}
