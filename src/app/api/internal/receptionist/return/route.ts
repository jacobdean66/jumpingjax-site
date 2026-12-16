import { createServiceRoleClient } from "@/lib/supabase/admin";
import { verifyRead, hashCall, hashCode } from "@/lib/returning/calls";
import { digest } from "@/lib/returning/session";
import { details } from "@/lib/returning/bookings";
import { privateJson } from "@/lib/security/request-guard";
export const runtime = "nodejs";
export async function POST(req: Request) {
  const reject = () => privateJson({ error: "unavailable" }, 403);
  if (
    Number(req.headers.get("content-length")) > 1024 ||
    req.headers.get("content-type") !== "application/json"
  )
    return reject();
  try {
    const { action, call, code, nonce, expires } = verifyRead(await req.json());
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
        .select("booking_kind,booking_id,email_digest,session_hash")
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
    const d = await details(db, email, { id: r.booking_id, kind });
    if (
      expires <= Date.now() ||
      (await lookup()).data?.session_hash !== r.session_hash
    )
      return reject();
    return privateJson({
      nonce,
      connected: true,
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
