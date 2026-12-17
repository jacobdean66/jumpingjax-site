import { verify } from "node:crypto";
import { z } from "zod";
import { digest } from "./session";
export const verifier = `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEAUroCJl1M5zVcb/PGpr2pIc4BC2uivzzrgIAJYcjNJFs=
-----END PUBLIC KEY-----`;
export const pair = z
  .object({
    action: z.literal("pair"),
    id: z.string().max(64),
    kind: z.enum(["facility", "rental"]),
    code: z.string().regex(/^\d{7}$/),
    consent: z.literal(true),
  })
  .strict();
const signed = z
  .object({
    payload: z.string().max(512),
    signature: z.string().regex(/^[A-Za-z0-9_-]{86}$/),
  })
  .strict();
const grant = z
  .object({
    tenant: z.literal("jumping-jax"),
    tool: z.literal("booking.return.read.v1"),
    action: z.enum(["open", "read", "close"]),
    nonce: z.string().uuid(),
    expires: z.number().int(),
    call: z.string().regex(/^[a-f0-9]{64}$/),
    code: z
      .string()
      .regex(/^\d{7}$/)
      .optional(),
  })
  .strict();
export function verifyRead(body: unknown, now = Date.now(), key = verifier) {
  const { payload, signature } = signed.parse(body);
  if (
    !verify(
      null,
      Buffer.from(payload),
      key,
      Buffer.from(signature, "base64url"),
    )
  )
    throw Error("Rejected");
  const result = grant.parse(JSON.parse(payload));
  if (
    result.expires <= now ||
    result.expires > now + 15000 ||
    (result.action === "open") !== !!result.code
  )
    throw Error("Expired");
  return result;
}
export const hashCall = (call: string) => digest("call/" + call);
export const hashCode = (code: string) => digest("pair/" + code);

// A paired call can propose delivery fields, never apply them or choose a recipient.
export const callPatch = z.union([
  z.object({ time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/) }).strict(),
  z.object({ address: z.string().trim().min(8).max(250).regex(/^[^\r\n]+$/) }).strict(),
  z.object({ note: z.string().trim().min(1).max(500) }).strict(),
]);
const callAction = z.discriminatedUnion("action", [
  grant.omit({code:true}).extend({
    action:z.literal("draft"), tool:z.literal("booking.return.assist.v1"), patch:callPatch,
    revision:z.string().regex(/^[a-f0-9]{64}$/),
  }).strict(),
  grant.omit({code:true}).extend({
    action:z.literal("text"), tool:z.literal("booking.return.assist.v1"),
    offer:z.string().regex(/^[a-f0-9]{64}$/), consent:z.literal(true), language:z.enum(["en","es"]),
  }).strict(),
]);
export function verifyCall(body: unknown, now = Date.now(), key = verifier) {
  const {payload,signature} = signed.extend({payload:z.string().max(3500)}).parse(body);
  const parsed = JSON.parse(payload);
  if (parsed.tool !== "booking.return.assist.v1") return verifyRead(body,now,key);
  if (!verify(null,Buffer.from(payload),key,Buffer.from(signature,"base64url"))) throw Error("Rejected");
  const a = callAction.parse(parsed);
  if (a.expires <= now || a.expires > now + 15000) throw Error("Expired");
  return a;
}
