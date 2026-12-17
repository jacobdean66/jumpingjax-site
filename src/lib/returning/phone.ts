import { verify, randomInt } from "node:crypto";
import { z } from "zod";
import { verifier } from "./calls";
import { digest } from "./session";
const text = z
  .string()
  .trim()
  .min(1)
  .max(150)
  .regex(/^[^<>\p{Cc}]+$/u);
const time = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
const item = z
  .object({
    name: text,
    mode: z.enum(["add", "remove", "set"]),
    quantity: z.number().int().min(0).max(100).nullable(),
  })
  .strict();
export const change = z.discriminatedUnion("type", [
  z
    .object({
      type: z.literal("move"),
      date: z.string().date(),
      time: time.nullable(),
    })
    .strict(),
  z
    .object({
      type: z.literal("party"),
      field: z.enum([
        "age",
        "theme",
        "child name",
        "balloon colors",
        "tablecloth colors",
      ]),
      value: text.max(80),
    })
    .strict(),
  z
    .object({
      type: z.literal("delivery"),
      field: z.enum(["note", "address", "time"]),
      value: text,
    })
    .strict(),
  z
    .object({ type: z.literal("items"), items: z.array(item).min(1).max(5) })
    .strict(),
  z.object({ type: z.literal("staff"), value: text }).strict(),
]);
const key = z.object({
  kind: z.enum(["rental", "facility"]),
  id: z.string().regex(/^(?:[1-9]\d{0,17}|[a-f0-9-]{36})$/),
});
const base = z.object({
  tenant: z.literal("jumping-jax"),
  tool: z.literal("booking.phone.edit.v1"),
  call: z.string().regex(/^[0-9a-f]{64}$/),
  expires: z.number().int(),
  nonce: z.string().uuid(),
});
const command = z.discriminatedUnion("action", [
  base
    .extend({
      action: z.literal("send"),
      email: z.string().email().max(254).toLowerCase(),
      consent: z.literal(true),
    })
    .strict(),
  base
    .extend({ action: z.literal("verify"), code: z.string().regex(/^\d{4}$/) })
    .strict(),
  base
    .extend({ action: z.literal("stage"), booking: key.strict(), change })
    .strict(),
  base
    .extend({
      action: z.literal("commit"),
      ticket: z.string().uuid(),
      confirmed: z.literal(true),
    })
    .strict(),
  base.extend({ action: z.literal("close") }).strict(),
]);
export function check(body: unknown, now = Date.now(), publicKey = verifier) {
  const { payload, signature } = z
    .object({
      payload: z.string().max(3072),
      signature: z.string().regex(/^[A-Za-z0-9_-]{86}$/),
    })
    .strict()
    .parse(body);
  if (
    !verify(
      null,
      Buffer.from(payload),
      publicKey,
      Buffer.from(signature, "base64url"),
    )
  )
    throw Error();
  const c = command.parse(JSON.parse(payload));
  if (c.expires <= now || c.expires > now + 15000) throw Error();
  return c;
}
export const pin = () => String(randomInt(10000)).padStart(4, "0");
export const hashPin = (call: string, code: string) =>
  digest("phone-pin/" + call + "/" + code);
const clean = (s: string) =>
  s
    .toLowerCase()
    .replace(/\b(six|eight)\b/g, (n) => (n === "six" ? "6" : "8"))
    .replace(/\b(feet|foot)\b/g, "ft")
    .replace(/\b(chairs|tables|generators)\b/g, (n) => n.slice(0, -1))
    .replace(/[^a-z0-9]/g, "");
export function changes(
  items: z.infer<typeof item>[],
  catalog: { slug: string; title: string }[],
  current: Map<string, number>,
) {
  const seen = new Set<string>();
  return items.map((i) => {
    const n = clean(i.name);
    const matches = catalog.filter(
      (x) => n && [clean(x.title), clean(x.slug)].includes(n),
    );
    if (matches.length !== 1) throw Error("name");
    const { slug, title } = matches[0];
    if (seen.has(slug)) throw Error();
    seen.add(slug);
    const before = current.get(slug) ?? 0;
    const after =
      i.mode === "set"
        ? i.quantity
        : i.mode === "add"
          ? before + (i.quantity ?? 1)
          : i.quantity === null
            ? 0
            : before - i.quantity;
    if (after === null || before === after || after < 0 || after > 100)
      throw Error();
    return { slug, title, before, after };
  });
}
