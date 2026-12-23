import { randomUUID } from "node:crypto";
import { Resend } from "resend";
import { createServiceRoleClient } from "@/lib/supabase/admin";
import { getResendFromAddress } from "@/lib/email/resend";
import { privateJson } from "@/lib/security/request-guard";
import { digest, type Session } from "@/lib/returning/session";
import {
  apply,
  commit,
  delivery,
  details,
  lines,
  read,
  review,
  revision,
  saveDelivery,
} from "@/lib/returning/bookings";
import { check, changes, pin, hashPin } from "@/lib/returning/phone";
import { syncConfirmedFacilityCalendar } from "@/lib/bookings/facility-calendar-sync";
export const runtime = "nodejs";
export async function POST(req: Request) {
  const reject = () => privateJson({ error: "unavailable" }, 403);
  try {
    if (
      req.headers.get("content-type") !== "application/json" ||
      Number(req.headers.get("content-length")) > 4096
    )
      return reject();
    const c = check(await req.json()),
      db = createServiceRoleClient(),
      call = digest("phone-edit/" + c.call);
    const reply = (data: object) => privateJson({ nonce: c.nonce, ...data });
    async function access(
      action: string,
      data?: object,
      email?: string,
      code?: string,
    ) {
      const { data: result, error } = await db.rpc("phone_edit_access", {
        p_call: call,
        p_action: action,
        p_data: data ?? null,
        p_email: email ?? null,
        p_pin: code ? hashPin(call, code) : null,
      });
      if (error) throw Error();
      return result;
    }
    if (c.action === "close") {
      await access("close");
      return reply({ closed: true });
    }
    if (c.action === "send") {
      const code = pin();
      if ((await access("send", undefined, c.email, code)) !== true)
        return reply({ sent: false });
      const r = await new Resend(process.env.RESEND_API_KEY).emails.send(
        {
          from: getResendFromAddress(),
          to: c.email,
          subject: "Jumping Jax booking edit by phone",
          text:
            "Your phone edit code is " +
            code +
            ". It expires in five minutes. Say it only on the call you started to Jumping Jax to manage your upcoming bookings. Never give us your website login code. If you did not request this, ignore this email.",
        },
        { idempotencyKey: "phone-edit-" + call },
      );
      if (r.error) {
        await access("close");
        return reply({ sent: false });
      }
      return reply({ sent: true });
    }
    if (c.action === "verify") {
      const s = await access("verify", undefined, undefined, c.code);
      if (!s?.id) return reply({ remaining: s?.remaining ?? 0 });
      const today = new Intl.DateTimeFormat("sv-SE", {
        timeZone: "America/New_York",
      }).format(new Date());
      const [r, f] = await Promise.all([
        db
          .from("bookings")
          .select("id,event_date,customer_email,rental_name")
          .ilike("customer_email", s.email.replace(/[\\%_]/g, "\\$&"))
          .in("status", ["pending", "approved"])
          .gt("event_date", today)
          .order("event_date")
          .limit(30),
        db
          .from("facility_bookings")
          .select("id,start_time,email,readable_time,party_label")
          .ilike("email", s.email.replace(/[\\%_]/g, "\\$&"))
          .in("status", ["pending", "confirmed"])
          .gt("start_time", new Date().toISOString())
          .order("start_time")
          .limit(30),
      ]);
      if (r.error || f.error) throw Error();
      return reply({
        bookings: [
          ...r.data
            .filter((b) => b.customer_email.toLowerCase() === s.email)
            .map((b) => ({
              kind: "rental",
              id: String(b.id),
              date: b.event_date,
              label: b.rental_name,
            })),
          ...f.data
            .filter((b) => b.email.toLowerCase() === s.email)
            .map((b) => ({
              kind: "facility",
              id: String(b.id),
              date: new Intl.DateTimeFormat("sv-SE", {
                timeZone: "America/New_York",
              }).format(new Date(b.start_time)),
              label: b.party_label + " " + b.readable_time,
            })),
        ],
      });
    }
    if (c.action === "stage") {
      const s: Session = await access("read");
      if (!s) return reject();
      const k = c.booking,
        v = await revision(db, s.email, k),
        { b, date } = await read(db, s.email, k);
      if (!["pending", "approved", "confirmed"].includes(b.status))
        return reject();
      const ticket = randomUUID(),
        ch = c.change;
      let summary = "",
        mode = "save",
        payload: object = ch;
      if (ch.type === "move") {
        if (k.kind === "rental" && ch.time) return reject();
        try {
          const p = await review(db, s, {
            ...k,
            change: "move",
            date: ch.date,
            time: ch.time,
          });
          if (p.revision !== v) throw Error();
          payload = {
            type: "move",
            data: commit.parse({
              action: "apply",
              operation: p.operation,
              approval: p.approval,
              revision: p.revision,
              ...k,
              change: "move",
              date: ch.date,
              time: ch.time,
              approved: true,
            }),
          };
          summary =
            "move from " +
            p.from +
            " to " +
            ch.date +
            (p.when ? " at " + p.when : "") +
            ", keeping the same duration";
        } catch {
          return reply({ issue: "date" });
        }
      } else if (ch.type === "delivery" && k.kind === "rental") {
        const d = (await details(db, s.email, k)).delivery;
        if (!d || d.revision !== v) throw Error();
        payload = {
          type: "delivery",
          data: delivery.parse({
            ...k,
            action: "delivery",
            revision: v,
            address: d.address,
            time: d.time,
            note: d.note,
            [ch.field]: ch.value,
            approved: true,
          }),
        };
        summary = "update the delivery " + ch.field + " to " + ch.value;
        mode = "delivery";
      } else if (ch.type === "party" && k.kind === "facility") {
        if (ch.field === "age" && !/^\d{1,2}$/.test(ch.value))
          return reply({ issue: "age" });
        summary = "change the " + ch.field + " to " + ch.value;
      } else if (ch.type === "items" && k.kind === "rental") {
        const existing = await lines(db, k.id, b.rental_item, b.rental_name);
        const catalog = await db
          .from("rental_inventory_items")
          .select("slug,title")
          .eq("public_visible", true)
          .eq("is_active", true);
        if (catalog.error) throw Error();
        for (const i of existing)
          if (!catalog.data.some((x) => x.slug === i.rental_item))
            catalog.data.push({ slug: i.rental_item, title: i.rental_name });
        let rows;
        try {
          rows = changes(
            ch.items,
            catalog.data,
            new Map(existing.map((i) => [i.rental_item, i.quantity ?? 1])),
          );
        } catch {
          return reply({ issue: "item" });
        }
        const end = new Date(
          Date.parse(date) + (Number(b.span_days ?? 1) - 1) * 86400000,
        )
          .toISOString()
          .slice(0, 10);
        for (const i of rows)
          if (i.after > i.before) {
            const stock = await db.rpc("rental_stock_window", {
              p_slug: i.slug,
              p_start: date,
              p_end: end,
              p_exclude: k.id,
            });
            if (
              stock.error ||
              !Number.isInteger(stock.data?.remaining) ||
              stock.data.remaining < i.after
            )
              return reply({ issue: "stock" });
          }
        payload = { type: "items", rows };
        summary = rows
          .map((i) => i.title + " from " + i.before + " to " + i.after)
          .join(", ");
        mode = "staff";
      } else if (ch.type === "staff") {
        summary = ch.value;
        mode = "staff";
      } else return reject();
      if (
        !(await access("stage", {
          ticket,
          k,
          v,
          payload,
          until: Date.now() + 90000,
        }))
      )
        throw Error();
      return reply({ ticket, summary, mode, date });
    }
    const session = await access("commit", { ticket: c.ticket });
    if (!session?.draft) return reject();
    const { k, v, payload } = session.draft;
    if (payload.type === "move") {
      const result = await apply(db, session, commit.parse(payload.data));
      return reply({ saved: result.changed, attention: result.attention });
    }
    if (payload.type === "delivery") {
      await saveDelivery(db, session, delivery.parse(payload.data));
      return reply({ delivery: true });
    }
    const result = await db.rpc("phone_edit_detail", {
      p_kind: k.kind,
      p_id: k.id,
      p_email: session.email,
      p_revision: v,
      p_ticket: c.ticket,
      p_change: payload,
    });
    if (result.error || result.data !== true) return reply({ saved: false });
    if (payload.type === "party") {
      let attention = true;
      try {
        const { b } = await read(db, session.email, k);
        attention =
          b.status === "confirmed" &&
          !(await syncConfirmedFacilityCalendar({ booking: b, supabase: db }));
      } catch {}
      return reply({ saved: true, attention });
    }
    const sent = await new Resend(process.env.RESEND_API_KEY).emails.send(
      {
        from: getResendFromAddress(),
        to: "jacobdean1166@gmail.com",
        subject: "Review requested for " + k.kind + " booking " + k.id,
        text:
          "Customer requested a change by phone. No change has been applied. Check current availability, charges and policy and confirm with the customer before editing. Customer input follows.\n" +
          JSON.stringify(payload),
      },
      { idempotencyKey: "phone-review-" + c.ticket },
    );
    if (!sent.error)
      await db
        .from("phone_edit_requests")
        .update({ notified: true })
        .eq("id", c.ticket);
    return reply({ queued: true, notified: !sent.error });
  } catch {
    return reject();
  }
}
