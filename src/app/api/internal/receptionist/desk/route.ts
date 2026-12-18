import { createHmac, timingSafeEqual } from "node:crypto";
import { privateJson } from "@/lib/security/request-guard";
import { createServiceRoleClient } from "@/lib/supabase/admin";
import { customerCards, seedBookingCard } from "@/lib/receptionist/desk/cards";
import { bridge, defaults } from "@/lib/receptionist/desk/model";

export async function POST(req: Request) {
  const key = process.env.RECEPTIONIST_DESK_HMAC_KEY;
  const ts = req.headers.get("x-desk-time") || "",
    signature = req.headers.get("x-desk-signature") || "";
  const denied = () => privateJson({ error: "Unavailable" }, 403);
  if (
    !key ||
    !/^([a-f0-9]{64})$/.test(key) ||
    !/^\d{13}$/.test(ts) ||
    Math.abs(Date.now() - Number(ts)) > 30000 ||
    !/^[a-f0-9]{64}$/.test(signature) ||
    Number(req.headers.get("content-length")) > 8192
  )
    return denied();
  const body = await req.text();
  if (
    body.length > 8192 ||
    !timingSafeEqual(
      createHmac("sha256", Buffer.from(key, "hex"))
        .update(ts + "." + body)
        .digest(),
      Buffer.from(signature, "hex"),
    )
  )
    return denied();
  const parsed = bridge.safeParse(
    await Promise.resolve()
      .then(() => JSON.parse(body))
      .catch(() => null),
  );
  if (!parsed.success) return privateJson({ error: "Invalid event" }, 400);
  const v = parsed.data;
  try {
    const db = createServiceRoleClient();
    if (v.type === "event") {
      const { data } = await db
        .rpc("receptionist_ingest", { event: v.event })
        .throwOnError();
      if (data && v.event.booking_id && v.event.phase !== "live")
        await seedBookingCard(v.event).catch(() =>
          console.warn("Booking card sync unavailable"),
        );
      if (
        data &&
        v.event.phase === "live" &&
        (v.event.phone || v.event.email) &&
        req.headers.get("x-desk-recall") === "1"
      ) {
        const p = v.event.phone || null,
          e = v.event.email || null;
        const [matches, previous, priorPhone, cards] = await Promise.all([
          db.rpc("receptionist_matches", { p, e }),
          db
            .from("receptionist_sessions")
            .select("id")
            .neq("id", v.event.id)
            .eq(e ? "email" : "phone", e || p)
            .limit(1),
          e && p
            ? db
                .from("receptionist_sessions")
                .select("id")
                .neq("id", v.event.id)
                .eq("phone", p)
                .limit(1)
            : null,
          customerCards({ phone: p, email: e }).catch(() => []),
        ]);
        if (!matches.error && !previous.error)
          return privateJson({
            accepted: true,
            known: !!(
              matches.data.length ||
              previous.data.length ||
              priorPhone?.data?.length ||
              cards.length
            ),
            verificationRequired: true,
          });
      }
      return privateJson({ accepted: data });
    }
    if (v.type === "ack") {
      await db
        .from("receptionist_actions")
        .update({ result: v.result })
        .eq("id", v.id)
        .is("result", null)
        .throwOnError();
      return privateJson({ ok: true });
    }
    const { data: s } = await db
      .from("receptionist_preferences")
      .update({
        heartbeat: new Date().toISOString(),
        capabilities: v.capabilities,
        applied: v.applied,
      })
      .eq("id", true)
      .select("settings,revision")
      .single()
      .throwOnError();
    const { data: commands } = await db
      .from("receptionist_actions")
      .select("id,session_id,action,detail")
      .is("result", null)
      .in("action", v.capabilities.length ? v.capabilities : ["none"])
      .gt("created", new Date(Date.now() - 30000).toISOString())
      .throwOnError();
    return privateJson({
      revision: s.revision,
      settings: s.revision === 0 ? defaults : s.settings,
      commands,
    });
  } catch {
    return privateJson({ error: "Unavailable" }, 503);
  }
}
