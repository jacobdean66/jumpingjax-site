import { NextResponse } from "next/server";
import { requireMobile } from "@/lib/mobile/session";
import { parsePushDevice, pushDeviceRow } from "@/lib/mobile/push-devices";
import { createServiceRoleClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const reply = (body: object, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

async function read(request: Request) {
  const auth = await requireMobile(request);
  if (!auth.ok) return { response: reply({ error: "Unauthorized" }, auth.status) };
  // Read-only agent sessions are not people and never receive alerts.
  if (auth.identity.readOnly) return { response: reply({ error: "Forbidden" }, 403) };
  const device = parsePushDevice(await request.json().catch(() => null));
  if (!device) return { response: reply({ error: "Invalid device" }, 400) };
  return { identity: auth.identity, device };
}

export async function POST(request: Request) {
  const input = await read(request);
  if (input.response) return input.response;
  const { error } = await createServiceRoleClient().from("staff_push_devices")
    .upsert(pushDeviceRow(input.device, input.identity), { onConflict: "token,bundle_id,environment" });
  if (error) {
    console.error("push device registration failed", error.code);
    return reply({ error: "Registration is unavailable" }, 503);
  }
  return reply({ ok: true });
}

export async function DELETE(request: Request) {
  const input = await read(request);
  if (input.response) return input.response;
  // Only the current owner can remove it, so a late sign-out cannot silence
  // the next person using the phone.
  const { error } = await createServiceRoleClient().from("staff_push_devices").delete()
    .eq("token", input.device.token).eq("bundle_id", input.device.bundleId).eq("environment", input.device.environment).eq("owner_id", input.identity.id);
  if (error) {
    console.error("push device removal failed", error.code);
    return reply({ error: "Removal is unavailable" }, 503);
  }
  return reply({ ok: true });
}
