import { createServiceRoleClient } from "@/lib/supabase/admin";
import { mobile, smsReady, sendText } from "@/lib/facility-parties/reminders/signalwire";
import { SWIPESIMPLE_FACILITY_DEPOSIT_URL } from "@/lib/payments/swipesimple";
import { verifyCall, hashCall, hashCode } from "@/lib/returning/calls";
import { digest } from "@/lib/returning/session";
import { details, revision } from "@/lib/returning/bookings";
import { privateJson } from "@/lib/security/request-guard";
export const runtime = "nodejs";
export async function POST(req: Request) {
  const reject = () => privateJson({ error: "unavailable" }, 403);
  if (
    Number(req.headers.get("content-length")) > 4096 ||
    req.headers.get("content-type") !== "application/json"
  )
    return reject();
  try {
    const command = verifyCall(await req.json());
    const { action, call, nonce, expires } = command;
    const code = "code" in command ? command.code : undefined;
    const db = createServiceRoleClient(),
      id = hashCall(call),
      now = new Date().toISOString();
    if (action === "close") {
      const deleted = await db
        .from("booking_return_calls")
        .delete()
        .eq("call_hash", id);
      if (deleted.error) return reject();
      return privateJson({ nonce, closed: true });
    }
    if (action === "open" && code) {
      await db.from("booking_return_calls").delete().lte("expires", now);
      const insert = await db
        .from("booking_return_calls")
        .insert({
          call_hash: id,
          pair_hash: hashCode(code),
          expires: new Date(Date.now() + 300000).toISOString(),
        });
      if (insert.error) return reject();
      return privateJson({ nonce, opened: true });
    }
    const lookup = () =>
      db
        .from("booking_return_calls")
        .select("booking_kind,booking_id,email_digest,session_hash,delivery_draft,draft_revision,deposit_text_at")
        .eq("call_hash", id)
        .gt("expires", new Date().toISOString())
        .maybeSingle();
    const { data: r, error } = await lookup();
    if (!r || error) return reject();
    if (!r.session_hash) return privateJson({ nonce, connected: false });
    const kind = r.booking_kind;
    if (kind !== "rental" && kind !== "facility") return reject();
    const field = kind === "rental" ? "customer_email" : "email";
    const record = await db
      .from(kind === "rental" ? "bookings" : "facility_bookings")
      .select(field)
      .eq("id", r.booking_id)
      .single();
    const email = String(
      (record.data &&
        ("email" in record.data
          ? record.data.email
          : record.data.customer_email)) ||
        "",
    )
      .trim()
      .toLowerCase();
    if (!email || digest("address/" + email) !== r.email_digest)
      return reject();
    const key = { id: r.booking_id, kind } as const;
    const before = kind === "facility" ? await revision(db,email,key) : null;
    const d = await details(db, email, { id: r.booking_id, kind });
    if (
      expires <= Date.now() ||
      (await lookup()).data?.session_hash !== r.session_hash
    )
      return reject();
    if (command.action === "draft") {
      if (!d.delivery || d.delivery.revision !== command.revision) return reject();
      const prior = r.draft_revision === command.revision ? r.delivery_draft : {};
      const saved = await db.from("booking_return_calls").update({
        delivery_draft: {...prior,...command.patch}, draft_revision:command.revision,
      }).eq("call_hash",id).eq("session_hash",r.session_hash).eq("booking_kind","rental")
        .eq("booking_id",r.booking_id).gt("expires",new Date().toISOString()).select("call_hash").single();
      if (saved.error || !saved.data) return reject();
      return privateJson({nonce,drafted:true});
    }
    let offer: string | null = null;
    if (kind === "facility" && before && d.url && d.url === SWIPESIMPLE_FACILITY_DEPOSIT_URL && !r.deposit_text_at) {
      const row = await db.from("facility_bookings").select("phone,total").eq("id",r.booking_id).single();
      const to = mobile(row.data?.phone);
      if (to && Number(row.data?.total) >= 50 && before === await revision(db,email,key)) {
        offer = digest("deposit/"+id+"/"+before+"/"+to);
        if (command.action === "text") {
          if (command.offer !== offer || !(await smsReady()) || expires <= Date.now()) return reject();
          const claim = await db.rpc("claim_call_deposit_text", {
            p_call:id,p_session:r.session_hash,p_id:r.booking_id,p_email:email,p_revision:before,
          });
          if (claim.error || claim.data !== true || expires <= Date.now()) return reject();
          const message = command.language === "es"
            ? "Jumping Jax: Si aún no pagó el depósito de $50, pague aquí: "
            : "Jumping Jax: If you haven't paid your $50 facility party deposit yet, pay here: ";
          await sendText(to,message + SWIPESIMPLE_FACILITY_DEPOSIT_URL + " · STOP to opt out");
          return privateJson({nonce,accepted:true});
        }
      }
    }
    if (command.action === "text") return reject();
    return privateJson({
      nonce,
      connected: true,
      offer,
      deliveryRevision: d.delivery?.revision ?? null,
      kind,
      date: d.date,
      status: d.status,
      balance:
        d.status !== "cancelled" && d.invoice
          ? Math.round(d.invoice.balanceDue * 100)
          : null,
      paymentLink: !!d.url,
      credit: d.credit,
    });
  } catch {
    return reject();
  }
}
