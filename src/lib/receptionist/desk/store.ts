import "server-only";
import { createServiceRoleClient } from "@/lib/supabase/admin";
import { loadBookingPaymentMap } from "@/lib/payments/store";
import { customerCards } from "./cards";
import {
  conflicts,
  defaults,
  type Booking,
  type Call,
  type Desk,
  type Memory,
} from "./model";

export async function payments(rows: Booking[]) {
  await Promise.all(
    (["rental", "facility"] as const).map(async (kind) => {
      const group = rows.filter((b) => b.kind === kind);
      const ledger = await loadBookingPaymentMap(
        kind,
        group.map((b) => b.id),
      ).catch(() => null);
      for (const b of group) {
        const entries = ledger?.get(b.id) || [];
        b.entries = entries.map((e) => ({
          date: e.paidAt,
          amount: e.amountCents,
          purpose: e.paymentPurpose,
          status: e.status,
        }));
        b.paid = ledger
          ? entries
              .filter((e) => e.status === "posted")
              .reduce((v, e) => v + e.amountCents, 0)
          : null;
      }
    }),
  );
  return rows;
}
export async function memory(
  p: string | null,
  e: string | null,
): Promise<Memory> {
  if (!p && !e) throw Error("Missing contact");
  const db = createServiceRoleClient();
  const historyFor = async (
    key: "phone" | "email",
    value: string | null,
  ): Promise<Call[]> => {
    if (!value) return [];
    const { data } = await db
      .from("receptionist_sessions")
      .select("*")
      .eq(key, value)
      .order("started", { ascending: false })
      .limit(51)
      .throwOnError();
    return data;
  };
  const [matches, byPhone, byEmail, cards] = await Promise.all([
    db.rpc("receptionist_matches", { p, e }),
    historyFor("phone", p),
    historyFor("email", e),
    customerCards({ phone: p, email: e }),
  ]);
  const history = [...byPhone, ...byEmail];
  if (matches.error) throw matches.error;
  const rows = matches.data as Booking[];
  const all = [...new Map(history.map((c) => [c.id, c])).values()].sort(
    (a, b) => b.started.localeCompare(a.started),
  );
  const truncated = all.length > 50 || rows.length > 50;
  return {
    calls: all.slice(0, 50),
    bookings: await payments(rows.slice(0, 50)),
    cards,
    truncated,
    conflict:
      truncated ||
      cards.length > 1 ||
      conflicts([...rows, ...all, ...cards], p, e),
  };
}
export async function linkedBookings(calls: Call[]) {
  const db = createServiceRoleClient();
  const rows: Booking[] = [];
  for (const kind of ["facility", "rental"] as const) {
    const ids = [
      ...new Set(
        calls.flatMap((c) =>
          c.kind === kind && c.booking_id ? [c.booking_id] : [],
        ),
      ),
    ];
    for (let i = 0; i < ids.length; i += 75) {
      const { data, error } = await db
        .from(kind === "facility" ? "facility_bookings" : "bookings")
        .select(
          kind === "facility"
            ? "id,status,total,name:customer_name,day:readable_date"
            : "id,status,total,name:customer_name,day:event_date",
        )
        .in("id", ids.slice(i, i + 75));
      if (error) throw error;
      for (const b of data)
        rows.push({
          ...b,
          kind,
          id: String(b.id),
          phone: null,
          email: null,
          address: null,
          entries: [],
          paid: null,
        });
    }
  }
  return payments(rows);
}
export async function dashboard(owner: boolean): Promise<Desk> {
  const db = createServiceRoleClient();
  const [sessions, pref, actions, intake] = await Promise.all([
    db
      .from("receptionist_sessions")
      .select("*")
      .order("started", { ascending: false })
      .limit(501)
      .throwOnError(),
    db.from("receptionist_preferences").select("*").single().throwOnError(),
    owner
      ? db
          .from("receptionist_actions")
          .select("session_id,actor,action,detail,result,created")
          .order("created", { ascending: false })
          .limit(100)
          .throwOnError()
      : null,
    owner
      ? db
          .from("answering_machine_calls")
          .select("id", { count: "exact", head: true })
          .in("status", ["needs_review", "failed"])
      : null,
  ]);
  const calls: Call[] = sessions.data.slice(0, 500),
    s = pref.data;
  return {
    calls,
    limited: sessions.data.length > 500,
    bookings: await linkedBookings(calls),
    settings: owner ? { ...defaults, ...s.settings } : null,
    revision: s.revision,
    online: Date.now() - Date.parse(s.heartbeat) < 60000,
    capabilities: s.capabilities,
    applied: s.applied,
    actions: actions?.data || [],
    intake: intake?.count ?? null,
  };
}
