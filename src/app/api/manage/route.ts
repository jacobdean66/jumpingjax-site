import { pair, hashCode } from "@/lib/returning/calls";
import { digest } from "@/lib/returning/session";
import { after, NextRequest } from "next/server";
import { randomUUID } from "node:crypto";
import { Resend } from "resend";
import { z } from "zod";
import { createServiceRoleClient } from "@/lib/supabase/admin";
import { privateJson, validateOwnerPost } from "@/lib/security/request-guard";
import { rateLimit } from "@/lib/rate-limit";
import { getResendFromAddress } from "@/lib/email/resend";
import {
  newCode,
  codeArgs,
  readSession,
  sessionFor,
} from "@/lib/returning/session";
import {
  delivery,
  saveDelivery,
  list,
  selection,
  preview,
  commit,
  details,
  review,
  apply,
  Review,
} from "@/lib/returning/bookings";

export const runtime = "nodejs";
export const maxDuration = 60;
const email = z.string().trim().email().max(254).toLowerCase();
const input = z.discriminatedUnion("action", [
  z
    .object({ action: z.literal("request"), email, consent: z.literal(true) })
    .strict(),
  z
    .object({
      action: z.literal("verify"),
      id: z.string().uuid(),
      email,
      code: z.string().regex(/^\d{8}$/),
    })
    .strict(),
  z.object({ action: z.literal("list") }).strict(),
  z.object({ action: z.literal("end") }).strict(),
  pair,
  selection.extend({ action:z.literal("callDraft"),kind:z.literal("rental") }).strict(),
  delivery,
  selection,
  preview,
  commit,
]);
const cookie = "jjx-booking-access";
function authenticated(token: string) {
  const res = privateJson({ ok: true });
  res.cookies.set(cookie, token, {
    path: "/api/manage",
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    maxAge: token ? 900 : 0,
  });
  return res;
}
export async function POST(req: NextRequest) {
  const reject =
    validateOwnerPost(req) ??
    rateLimit(req, { scope: "manage", windowMs: 60000, limit: 40 });
  if (reject) return reject;
  if (Number(req.headers.get("content-length")) > 4096)
    return privateJson({ error: "invalid" }, 413);
  const parsed = input.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return privateJson({ error: "invalid" }, 400);
  const d = parsed.data;

  try {
    const db = createServiceRoleClient();
    if (d.action === "request") {
      const limited = rateLimit(req, {
        scope: "manage-mail",
        windowMs: 3600000,
        limit: 10,
      });
      if (limited) return limited;
      if (!process.env.RESEND_API_KEY)
        return privateJson({ error: "unavailable" }, 503);
      const id = randomUUID();
      after(async () => {
        try {
          if (!(await list(db, d.email)).length) return;
          const code = newCode();
          const result = await db.rpc(
            "booking_return_access",
            codeArgs(d.email, id, code, true),
          );
          if (result.error || result.data !== true) return;
          // Never persist codes in the notification outbox, transcript or logs.
          await new Resend(process.env.RESEND_API_KEY).emails.send(
            {
              from: getResendFromAddress(),
              to: d.email,
              subject: "Your Jumping Jax booking access code",
              text:
                "Your code is " +
                code +
                ". Enter it only on jumpingjaxllc.com/manage within 10 minutes. Never read this code to anyone. If you did not request it, ignore this email.\n\nSu código es " +
                code +
                ". Úselo solo en jumpingjaxllc.com/manage durante los próximos 10 minutos. No lo comparta.",
            },
            { idempotencyKey: "booking-access-" + id },
          );
        } catch {
          console.error("[manage] access unavailable");
        }
      });
      return privateJson({ id });
    }
    if (d.action === "verify") {
      const result = await db.rpc(
        "booking_return_access",
        codeArgs(d.email, d.id, d.code),
      );
      if (result.error || result.data !== true)
        return privateJson({ error: "code" }, 403);
      return authenticated(sessionFor(d.email));
    }
    const session = readSession(req.cookies.get(cookie)?.value ?? "");
    if (d.action === "end") {
      if (session)
        await db
          .from("booking_return_calls")
          .delete()
          .eq("session_hash", digest("share/" + session.id));
      return authenticated("");
    }
    if (!session) return privateJson({ error: "expired" }, 401);
    if (d.action === "pair") {
      const limited = rateLimit(req, {
        scope: "manage-pair",
        limit: 5,
        windowMs: 300000,
      });
      if (limited) return limited;
      await details(db, session.email, d);
      const share = digest("share/" + session.id);
      await db.from("booking_return_calls").delete().eq("session_hash", share);
      const paired = await db
        .from("booking_return_calls")
        .update({
          session_hash: share,
          email_digest: digest("address/" + session.email),
          booking_kind: d.kind,
          booking_id: d.id,
        })
        .eq("pair_hash", hashCode(d.code))
        .is("session_hash", null)
        .gt("expires", new Date().toISOString())
        .select("session_hash")
        .maybeSingle();
      if (paired.error || !paired.data)
        return privateJson({ error: "pair" }, 409);
      return privateJson({ shared: true });
    }
    if (d.action === "list")
      return privateJson({ bookings: await list(db, session.email) });
    if (d.action === "callDraft") {
      const current = await details(db,session.email,d);
      if (!current.delivery) throw new Review();
      const draft = await db.from("booking_return_calls").select("delivery_draft")
        .eq("session_hash",digest("share/"+session.id)).eq("email_digest",digest("address/"+session.email))
        .eq("booking_kind","rental").eq("booking_id",d.id)
        .eq("draft_revision",current.delivery.revision).gt("expires",new Date().toISOString()).single();
      if (draft.error || !draft.data?.delivery_draft) throw new Review();
      const proposal = delivery.parse({action:"delivery",kind:"rental",id:d.id,approved:true,
        revision:current.delivery.revision,time:current.delivery.time,address:current.delivery.address,
        note:current.delivery.note,...draft.data.delivery_draft});
      return privateJson({...current,delivery:{...current.delivery,
        time:proposal.time,address:proposal.address,note:proposal.note}});
    }
    if (d.action === "delivery") return privateJson(await saveDelivery(db, session, d));
    if (d.action === "details")
      return privateJson(await details(db, session.email, d));
    if (d.action === "review") return privateJson(await review(db, session, d));
    return privateJson(await apply(db, session, d));
  } catch (e) {
    if (e instanceof Review) return privateJson({ error: "review" }, 409);
    return privateJson({ error: "unavailable" }, 503);
  }
}
