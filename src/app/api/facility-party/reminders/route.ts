import { randomInt, randomUUID } from "node:crypto";
import { z } from "zod";
import { privateJson, validateOwnerPost } from "@/lib/security/request-guard";
import { rateLimit } from "@/lib/rate-limit";
import { createServiceRoleClient } from "@/lib/supabase/admin";
import { hasHostGuestListAccess } from "@/lib/facility-parties/host-guest-list";
import { household } from "@/lib/facility-parties/household-store";
import { preferences } from "@/lib/facility-parties/reminders/rules";
import {
  email,
  matches,
  sign,
} from "@/lib/facility-parties/reminders/delivery";
import { verifyAdminAccess } from "@/lib/admin/session";

const schema = z
  .object({
    action: z.enum(["get", "request", "confirm", "stop", "log"]),
    id: z.string().uuid(),
    host: z.string().max(800).optional(),
    recipient: z.string().trim().email().max(254).optional(),
    pin: z
      .string()
      .regex(/^\d{6}$/)
      .optional(),
    prefs: preferences.optional(),
    proof: z.string().max(100).optional(),
  })
  .strict();
const fail = () =>
  privateJson({ error: "Unable to update reminders. Try again." }, 503);
export async function POST(req: Request) {
  const guard =
    validateOwnerPost(req) ??
    rateLimit(req, { scope: "party-notices", limit: 60, windowMs: 3600000 });
  if (guard) return guard;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success)
    return privateJson(
      { error: "Check the email, code and reminder choices." },
      400,
    );
  try {
    const { action, id, host, pin, recipient, prefs, proof } = parsed.data;
    const db = createServiceRoleClient(),
      subs = () => db.from("facility_party_subscriptions");
    const stop = { disabled_at: new Date().toISOString() };
    if (action === "stop" && proof) {
      if (!matches(proof, sign("stop:" + id)))
        return privateJson({ error: "Use the link in your reminder." }, 403);
      const { error } = await subs().update(stop).eq("id", id);
      return error ? fail() : privateJson({ ok: true });
    }
    if (action === "log") {
      if (!(await verifyAdminAccess()).ok)
        return privateJson({ error: "Please sign in." }, 401);
      const log = await db
        .from("facility_party_deliveries")
        .select("event,status,channel,created_at,reason")
        .eq("booking_id", id)
        .order("created_at", { ascending: false })
        .limit(80);
      return log.error ? fail() : privateJson({ logs: log.data });
    }
    const device = household(req, id);
    if (host && !hasHostGuestListAccess(id, host))
      return privateJson({ error: "Reopen your dashboard." }, 403);
    const owner = host ? sign("host:" + id) : device.owner;
    const scope = host ? "host" : "guest";
    if (action === "stop") {
      const { error } = await subs()
        .update(stop)
        .eq("booking_id", id)
        .eq("owner_hash", owner)
        .eq("channel", "email");
      return error ? fail() : privateJson({ ok: true });
    }
    if (action === "get") {
      const result = await subs()
        .select("preferences")
        .eq("booking_id", id)
        .eq("owner_hash", owner)
        .eq("channel", "email")
        .is("disabled_at", null)
        .limit(1);
      return result.error
        ? fail()
        : device.save(
            privateJson({ prefs: result.data[0]?.preferences ?? null }),
          );
    }
    const party = await db
      .from("facility_bookings")
      .select("email")
      .eq("id", id)
      .in("status", ["confirmed", "approved", "pending"])
      .gte("end_time", new Date().toISOString())
      .maybeSingle();
    if (!party.data)
      return privateJson({ error: "Reminder signup is unavailable." }, 409);
    const to = z
      .string()
      .email()
      .safeParse((host ? party.data.email : recipient)?.trim().toLowerCase());
    if (!to.success || !prefs)
      return privateJson(
        { error: "Select a reminder and check the email." },
        400,
      );
    if (!host && party.data.email?.trim().toLowerCase() === to.data)
      return action === "request"
        ? device.save(privateJson({ ok: true }))
        : privateJson({ error: "Check your code or request a new one." }, 400);
    const seed = JSON.stringify([id, owner, to.data, prefs]);
    const digest = (value: string) => sign("confirm:" + seed + ":" + value);
    const limited = rateLimit(req, {
      scope: "party-subscribe-" + action,
      limit: action === "request" ? 5 : 10,
      windowMs: 3600000,
    });
    if (limited) return limited;
    if (action === "request") {
      const value = randomInt(1000000).toString().padStart(6, "0");
      const codes = () => db.from("facility_party_email_codes");
      const issued = new Date();
      const challenge = await codes().upsert(
        {
          booking_id: id,
          owner_hash: owner,
          digest: digest(value),
          issued_at: issued.toISOString(),
          attempts: 0,
        },
        { onConflict: "booking_id,owner_hash" },
      );
      if (challenge.error) return fail();
      await codes()
        .delete()
        .lt("issued_at", new Date(issued.getTime() - 600000).toISOString());
      await email(
        to.data,
        "Confirm your Jumping Jax email reminders",
        "Your verification code is " +
          value +
          ". Enter it on your party page within 10 minutes to opt in. If you did not request reminders, ignore this email.",
        "subscribe-" + randomUUID(),
      );
      return device.save(privateJson({ ok: true }));
    }
    const invalid = () =>
      privateJson(
        { error: "Check the latest code or request a new one." },
        400,
      );
    if (!pin) return invalid();
    const result = await db.rpc("confirm_party_reminders", {
      p_booking: id,
      p_owner: owner,
      p_digest: digest(pin),
      p_recipient: to.data,
      p_audience: scope,
      p_preferences: prefs,
    });
    if (result.error) return fail();
    return result.data === true
      ? device.save(privateJson({ ok: true }))
      : invalid();
  } catch {
    return fail();
  }
}
