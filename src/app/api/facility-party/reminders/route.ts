import {
  mobile,
  smsReady,
  sendText,
} from "@/lib/facility-parties/reminders/signalwire";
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
    recipient: z.string().trim().max(254).optional(),
    channel: z.enum(["email", "sms"]).default("email"),
    consent: z.literal(true).optional(),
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
      { error: "Check the contact, code and reminder choices." },
      400,
    );
  try {
    const { action, id, host, pin, recipient, prefs, proof, channel, consent } =
      parsed.data;
    const sms = channel === "sms";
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
        .select("event,status,channel,created_at,reason,receipt")
        .eq("booking_id", id)
        .order("created_at", { ascending: false })
        .limit(80);
      return log.error
        ? fail()
        : privateJson({ logs: log.data, smsReady: await smsReady() });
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
        .eq("channel", channel);
      return error ? fail() : privateJson({ ok: true });
    }
    if (action === "get") {
      const result = await subs()
        .select("preferences,channel")
        .eq("booking_id", id)
        .eq("owner_hash", owner)
        .is("disabled_at", null);
      return result.error
        ? fail()
        : device.save(
            privateJson({
              prefs: result.data.find(row=>row.channel===channel)?.preferences ?? null,
              textActive:result.data.some(row=>row.channel==="sms"),
              smsReady: await smsReady(),
            }),
          );
    }
    const party = await db
      .from("facility_bookings")
      .select("email,phone")
      .eq("id", id)
      .in("status", ["confirmed", "approved", "pending"])
      .gte("end_time", new Date().toISOString())
      .maybeSingle();
    if (!party.data)
      return privateJson({ error: "Reminder signup is unavailable." }, 409);
    if (sms && !consent)
      return privateJson(
        { error: "Please agree to receive party texts first." },
        400,
      );
    if (sms && !(await smsReady()))
      return privateJson(
        { error: "Text reminders are unavailable. Email is still available." },
        503,
      );
    const bookingContact = sms
      ? mobile(party.data.phone)
      : party.data.email?.trim().toLowerCase();
    const to = sms
      ? z
          .string()
          .regex(/^\+1\d{10}$/)
          .safeParse(host ? bookingContact : mobile(recipient))
      : z
          .string()
          .email()
          .safeParse(host ? bookingContact : recipient?.toLowerCase());
    if (!to.success || !prefs)
      return privateJson(
        {
          error: sms
            ? "Choose a reminder and check the US mobile number."
            : "Select a reminder and check the email.",
        },
        400,
      );
    if (!host && bookingContact === to.data)
      return action === "request"
        ? device.save(privateJson({ ok: true }))
        : privateJson({ error: "Check your code or request a new one." }, 400);
    const seed = JSON.stringify(
      sms ? ["sms-v1", id, owner, to.data, prefs] : [id, owner, to.data, prefs],
    );
    const digest = (value: string) => sign("confirm:" + seed + ":" + value);
    const limited = rateLimit(req, {
      scope: "party-subscribe-" + action,
      limit: action === "request" ? 5 : 10,
      windowMs: 3600000,
    });
    if (limited) return limited;
    if (action === "request") {
      const value = randomInt(1000000).toString().padStart(6, "0");
      if (sms) {
        const issued = await db.rpc("request_party_sms", {
          p_booking: id,
          p_owner: owner,
          p_digest: digest(value),
          p_hash: sign("sms-limit:" + to.data),
        });
        if (issued.error) return fail();
        if (!issued.data)
          return privateJson(
            {
              error:
                "Please wait before requesting another code. Limit of three per hour.",
            },
            429,
          );
        await sendText(
          to.data,
          "Jumping Jax: " +
            value +
            " is your party reminder code. Expires in 10 minutes. Ignore if not requested. Reply STOP to opt out.",
        );
        return device.save(privateJson({ ok: true }));
      }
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
    const result = await db.rpc(
      sms ? "confirm_party_sms" : "confirm_party_reminders",
      {
        p_booking: id,
        p_owner: owner,
        p_digest: digest(pin),
        p_recipient: to.data,
        p_audience: scope,
        p_preferences: prefs,
      },
    );
    if (result.error) return fail();
    return result.data === true
      ? device.save(privateJson({ ok: true }))
      : invalid();
  } catch {
    return fail();
  }
}
