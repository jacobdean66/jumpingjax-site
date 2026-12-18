import { createHmac } from "node:crypto";

// Only the admitted media runtime owns the scope and the transfer capability.
export function createDesk({
  origin,
  key,
  callingNumber,
  transfer,
  guidance,
  applySettings,
  outcome,
  onRecognition,
  send = fetch,
  now = Date.now,
}) {
  if (!/^[a-f0-9]{64}$/.test(key) || new URL(origin).protocol !== "https:")
    throw Error("Desk configuration missing");
  const sessions = new Map(),
    claimed = new Set();
  const digest = (s) =>
    createHmac("sha256", Buffer.from(key, "hex")).update(s).digest("hex");
  const request = async (payload, recall = false) => {
    const time = String(now()),
      body = JSON.stringify(payload);
    const res = await send(new URL("/api/internal/receptionist/desk", origin), {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(3500),
      body,
      headers: {
        "content-type": "application/json",
        "x-desk-recall": recall ? "1" : "0",
        "x-desk-time": time,
        "x-desk-signature": digest(time + "." + body),
      },
    });
    if (!res.ok) throw Error("Desk unavailable");
    return res.json();
  };
  let applied = null,
    busy = false;
  const lookup = (scope) =>
    scope?.tenantId === "jumping-jax" ? sessions.get(scope.callId) : null;
  const publish = async (record, phase = "live") => {
    const final = outcome?.(record.scope);
    const event = { ...record.event, seq: ++record.event.seq, phase };
    if (final) {
      event.summary = final.summary;
      if (phase !== "live") event.phase = final.phase;
    }
    record.lastSent = now();
    try {
      const contact = JSON.stringify([event.phone, event.email]);
      const recall = record.checked !== contact && phase === "live";
      const response = await request({ type: "event", event }, recall);
      if (
        recall &&
        typeof response.known === "boolean" &&
        lookup(record.scope) === record &&
        event.email === record.event.email
      ) {
        record.checked = contact;
        onRecognition?.(record.scope, {
          known: response.known,
          verificationRequired: true,
        });
      }
      return response;
    } catch {
      return { unavailable: true };
    }
  };
  return {
    hasCalls() {
      return sessions.size > 0;
    },
    async start(scope) {
      if (scope.tenantId !== "jumping-jax" || !scope.callId || lookup(scope))
        return;
      const phone = callingNumber(scope);

      const event = {
        id: digest("session:" + scope.callId),
        seq: 0,
        phone: phone || null,
        started: new Date(now()).toISOString(),
        channel: "phone",
        summary: "Incoming call",
      };
      const row = {
        scope: { tenantId: scope.tenantId, callId: scope.callId },
        event,
        outcome: "missed",
      };
      sessions.set(scope.callId, row);
      return publish(row);
    },
    async turn(scope, source) {
      const row = lookup(scope);
      if (!row) return;
      const labels = {
        "public-fact": "Business information",
        "owner-approved-policy": "Business policy",
        clarification: "Needs clarification",
        "website-rental-form": "Rental booking in progress",
        "website-party-form": "Party booking in progress",
        rental: "Rental enquiry",
        party: "Party enquiry",
      };
      if (!["pending", "callback", "booked"].includes(row.outcome)) {
        row.event.summary = Object.hasOwn(labels, source)
          ? labels[source]
          : "Customer enquiry";
        row.outcome = ["public-fact", "owner-approved-policy"].includes(source)
          ? "resolved"
          : "review";
      }
      return publish(row);
    },
    async receipt(input, r) {
      const row = lookup(input);
      if (!row) return;
      if (r?.stage === "submitted_pending_confirmation") {
        row.outcome = "pending";
        row.event.summary = "Booking request submitted. Check confirmation.";
        const id = String(r.websiteBookingId ?? r.bookingId ?? "");
        const kind = /^[1-9]\d{0,14}$/.test(id)
          ? "rental"
          : /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(
                id,
              )
            ? "facility"
            : null;
        if (kind && (!r.kind || kind === r.kind)) {
          row.event.kind = kind;
          row.event.booking_id = id;
          if (
            r.websiteStatus === (kind === "facility" ? "confirmed" : "approved")
          ) {
            row.outcome = "booked";
            row.event.summary = "Website confirmed the booking.";
          }
        }
      } else if (
        Number.isSafeInteger(r?.revision) &&
        ["collecting", "ready_to_fill"].includes(r.stage) &&
        !r.question?.retryCalendar
      ) {
        const key = {
          customerEmail: "email",
          customerName: "name",
          parentName: "name",
          eventAddress: "address",
        }[input.key];
        if (
          !["email", "name", "address"].includes(key) ||
          typeof input.value !== "string" ||
          /(?:\d[ -]?){13,}|\b(?:cvv|cvc|security code|card number)\b/i.test(
            input.value,
          )
        )
          return;
        row.event[key] = input.value
          .trim()
          .slice(0, key === "name" ? 100 : 240);
      } else return;
      return publish(row);
    },
    async callback(scope) {
      const row = lookup(scope);
      if (row) {
        row.outcome = "callback";
        row.event.summary = "Staff callback requested";
        return publish(row);
      }
    },
    async end(scope) {
      const row = lookup(scope);
      if (!row) return;
      sessions.delete(scope.callId);
      return publish(row, row.outcome);
    },
    async poll() {
      if (busy) return;
      busy = true;
      try {
        const handlers = { transfer, guidance };
        const capabilities = Object.keys(handlers).filter(
          (a) => typeof handlers[a] === "function",
        );
        const r = await request({ type: "poll", capabilities, applied });
        if (applySettings && (await applySettings(r.settings)) === true)
          applied = r.revision;
        else if (applySettings) applied = null;
        for (const cmd of r.commands) {
          if (claimed.has(cmd.id) || !capabilities.includes(cmd.action))
            continue;
          const row = [...sessions.values()].find(
            (s) => s.event.id === cmd.session_id,
          );
          if (!row) continue;
          claimed.add(cmd.id);
          setTimeout(() => claimed.delete(cmd.id), 60000).unref();
          let result = "failed";
          try {
            if (
              (await handlers[cmd.action](row.scope, cmd.detail))?.accepted ===
              true
            )
              result = "accepted";
          } catch {}
          await request({ type: "ack", id: cmd.id, result });
        }
        await Promise.all(
          [...sessions.values()]
            .filter((row) => now() - row.lastSent >= 20000)
            .map((row) => publish(row)),
        );
        return true;
      } catch {
        return false;
      } finally {
        busy = false;
      }
    },
  };
}
