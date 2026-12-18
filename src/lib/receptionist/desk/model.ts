import { z } from "zod";

export function phone(value: string | null | undefined) {
  const n = value?.trim() || "";
  if (!/^\+?[\d ().-]+$/.test(n)) return null;
  const digits = n.replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
  return /^[2-9]\d{9}$/.test(digits) ? digits : null;
}
export function email(value: string | null | undefined) {
  const n = value?.trim().toLowerCase();
  return n && n.length <= 254 && z.email().safeParse(n).success ? n : null;
}
const safe = (length: number) =>
  z
    .string()
    .trim()
    .max(length)
    .refine(
      (s) =>
        !/(?:\d[ -]?){13,}|\b(?:cvv|cvc|security code|card number)\b/i.test(s),
    );
const contact = {
  phone: z.string().max(30).transform(phone).nullable().optional(),
  email: z.string().max(254).transform(email).nullable().optional(),
};
const id = z.string().regex(/^[a-zA-Z0-9_:.-]{1,128}$/);
export const session = z
  .strictObject({
    id,
    seq: z.int().nonnegative(),
    started: z.iso.datetime(),
    channel: z.enum(["phone", "sms", "chat", "desk"]),
    phase: z.enum([
      "live",
      "missed",
      "manager",
      "review",
      "callback",
      "quote",
      "pending",
      "booked",
      "resolved",
    ]),
    ...contact,
    name: safe(100).nullish(),
    summary: safe(800).nullish(),
    address: safe(240).nullish(),
    kind: z.enum(["facility", "rental"]).nullish(),
    booking_id: z
      .string()
      .regex(/^(?:[\da-f-]{36}|\d{1,15})$/i)
      .nullish(),
    estimate: z.int().min(0).max(100000000).nullish(),
  })
  .refine((v) =>
    v.kind === "rental"
      ? /^[1-9]\d{0,14}$/.test(v.booking_id || "")
      : v.kind === "facility"
        ? z.uuid().safeParse(v.booking_id).success
        : !v.booking_id,
  );
const task = z.strictObject({
  state: z.enum(["open", "done"]),
  assignee: safe(60),
  due: z.iso.datetime().nullable(),
  note: safe(600),
  urgent: z.boolean(),
});
export const modes = [
  "Full service",
  "Enquiries only",
  "Human routing",
] as const;
export const weekdays = [
  "Mon",
  "Tue",
  "Wed",
  "Thu",
  "Fri",
  "Sat",
  "Sun",
] as const;
export const guidance = {
  clarify: "Ask for clarification",
  date: "Ask for the event date",
  service: "Clarify which service",
  verify: "Verify event details",
  callback: "Ask about callback permission",
};
const clock = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
export const settings = z
  .strictObject({
    mode: z.enum(modes),
    afterHours: z.enum(modes),
    schedule: z.boolean(),
    open: clock,
    close: clock,
    days: z.array(z.enum(weekdays)).max(7),
    onRequest: z.boolean(),
    escalate: z.boolean(),
    policy: safe(1200),
  })
  .refine((v) => !v.schedule || (v.open !== v.close && v.days.length > 0));
export const defaults: z.infer<typeof settings> = {
  mode: "Enquiries only",
  afterHours: "Enquiries only",
  schedule: false,
  open: "09:00",
  close: "17:00",
  days: [...weekdays],
  onRequest: false,
  escalate: false,
  policy: "",
};
export const edit = z.discriminatedUnion("type", [
  z
    .strictObject({ type: z.literal("memory"), ...contact })
    .refine((x) => !!(x.phone || x.email)),
  z.strictObject({ type: z.literal("task"), id, revision: z.int(), task }),
  z
    .strictObject({
      type: z.literal("add"),
      ...contact,
      name: safe(100),
      summary: safe(800).refine(Boolean),
      address: safe(240),
    })
    .refine((x) => !!(x.phone || x.email)),
  z.strictObject({ type: z.literal("settings"), revision: z.int(), settings }),
  z.strictObject({
    type: z.literal("action"),
    id,
    action: z.enum(["transfer", "guidance", "correct", "flag", "teach"]),
    detail: safe(600),
  }),
]);
export const bridge = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("event"), event: session }),
  z.strictObject({
    type: z.literal("poll"),
    capabilities: z.array(z.enum(["guidance", "transfer"])),
    applied: z.int().nullable(),
  }),
  z.strictObject({
    type: z.literal("ack"),
    id: z.uuid(),
    result: z.enum(["accepted", "failed"]),
  }),
]);
export type Call = z.infer<typeof session> & {
  revision: number;
  seen: string;
  task: Partial<z.infer<typeof task>>;
};
export type Booking = {
  kind: "facility" | "rental";
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  day: string;
  status: string;
  total: number | null;
  paid: number | null;
  entries: { date: string; amount: number; purpose: string; status: string }[];
};
export type Memory = {
  bookings: Booking[];
  calls: Call[];
  conflict: boolean;
  truncated: boolean;
  cards: {
    id: string;
    href: string;
    name: string;
    address?: string;
    paymentLabel?: string;
  }[];
};
export type Desk = {
  calls: Call[];
  bookings: Booking[];
  settings: typeof defaults | null;
  revision: number;
  online: boolean;
  applied: number | null;
  capabilities: string[];
  actions: {
    session_id: string;
    action: string;
    detail: string;
    actor: string;
    created: string;
    result: string | null;
  }[];
  limited: boolean;
  intake: number | null;
};
export function conflicts(
  rows: {
    phone?: string | null;
    email?: string | null;
    name?: string | null;
  }[],
  p?: string | null,
  e?: string | null,
) {
  const keys = (values: (string | null | undefined)[]) =>
    new Set(values.filter(Boolean)).size;
  return (
    keys([p, ...rows.map((r) => r.phone)]) > 1 ||
    keys([e, ...rows.map((r) => r.email)]) > 1 ||
    keys(rows.map((r) => r.name?.trim().toLowerCase())) > 1
  );
}
export const live = (c: Call, now: number) =>
  c.phase === "live" && now - Date.parse(c.seen) < 90000;
export function waiting(c: Call, now: number) {
  return c.task.state
    ? c.task.state === "open"
    : !live(c, now) && !["resolved", "booked"].includes(c.phase);
}
export const day = (date: string | number) =>
  new Date(date).toLocaleDateString("en-CA", { timeZone: "America/New_York" });
export function metrics(calls: Call[], bookings: Booking[]) {
  const linked = bookings.filter((b) =>
    calls.some((c) => c.kind === b.kind && c.booking_id === b.id),
  );
  const confirmed = linked.filter((b) =>
    ["approved", "confirmed"].includes(b.status),
  );
  return {
    confirmed: confirmed.length,
    value: confirmed.some((b) => b.total == null)
      ? null
      : confirmed.reduce((n, b) => n + Math.round(Number(b.total) * 100), 0),
    paid: linked.some((b) => b.paid == null)
      ? null
      : linked.reduce((n, b) => n + (b.paid || 0), 0),
    quotes: calls
      .filter(
        (c) => c.phase === "quote" && !c.booking_id && c.task.state !== "done",
      )
      .reduce((n, c) => n + (c.estimate || 0), 0),
  };
}

// An explicit display projection keeps saved payment credentials out of the browser response.
export const cardResult = z
  .array(
    z
      .strictObject({
        id: z.string().regex(/^[A-Za-z0-9_-]{1,80}$/),
        href: z
          .string()
          .regex(/^\/admin\/[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*$/),
        name: safe(100),
        address: safe(240).nullish(),
        brand: z
          .string()
          .regex(/^[a-zA-Z -]{1,30}$/)
          .nullish(),
        last4: z
          .string()
          .regex(/^\d{4}$/)
          .nullish(),
      })
      .transform(({ id, href, name, address, brand, last4 }) => ({
        id,
        href,
        name,
        address: address || undefined,
        paymentLabel: last4 ? (brand || "Card") + " •••• " + last4 : undefined,
      })),
  )
  .max(50);

export const profile = z
  .strictObject({
    name: safe(100).refine(Boolean),
    phone: z
      .string()
      .trim()
      .max(30)
      .refine((s) => !s || !!phone(s))
      .transform(phone),
    email: z
      .string()
      .trim()
      .max(254)
      .refine((s) => !s || !!email(s))
      .transform(email),
    address: safe(240),
    notes: safe(800),
    preference: z.enum(["Ask first", "Phone", "Text", "Email"]),
  })
  .refine(
    (v) =>
      !!(v.phone || v.email) &&
      (v.preference === "Ask first" ||
        (v.preference === "Email" ? !!v.email : !!v.phone)),
  );
export type Profile = z.infer<typeof profile> & {
  id: string;
  revision: number;
  updated_at: string;
  updated_by: string;
};
export const customerRequest = z.discriminatedUnion("type", [
  z
    .strictObject({
      type: z.literal("save"),
      profile,
      id: z.uuid().optional(),
      revision: z.int().positive().optional(),
      distinct: z.boolean(),
    })
    .refine((v) => !!v.id === !!v.revision),
  z.strictObject({
    type: z.literal("search"),
    query: z.string().trim().max(254),
  }),
]);
