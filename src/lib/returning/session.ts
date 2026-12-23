import {
  createHmac,
  randomInt,
  randomUUID,
  timingSafeEqual,
} from "node:crypto";
import { z } from "zod";

const session = z
  .object({
    email: z.string().email().max(254),
    expires: z.number().int(),
    id: z.string().uuid(),
  })
  .strict();
export type Session = z.infer<typeof session>;
export function digest(value: string) {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key || key.length < 32) throw Error("Missing signing key");
  return createHmac("sha256", key)
    .update("jumping-jax/return/v1/" + value)
    .digest("hex");
}
export function sign(value: object) {
  const body = Buffer.from(JSON.stringify(value)).toString("base64url");
  return body + "." + digest("session/" + body);
}
export function readSession(token: string, now = Date.now()): Session | null {
  if (!/^[a-zA-Z0-9_-]{1,2048}\.[a-f0-9]{64}$/.test(token)) return null;
  const [body, signature] = token.split(".");
  if (
    !timingSafeEqual(
      Buffer.from(signature),
      Buffer.from(digest("session/" + body)),
    )
  )
    return null;
  try {
    const result = session.parse(
      JSON.parse(Buffer.from(body, "base64url").toString()),
    );
    return result.expires > now && result.expires <= now + 900000
      ? result
      : null;
  } catch {
    return null;
  }
}
export const newCode = () => randomInt(10000000, 100000000).toString();
export function sessionFor(email: string) {
  return sign({ id: randomUUID(), email, expires: Date.now() + 900000 });
}
export function codeArgs(
  email: string,
  id: string,
  code: string,
  create = false,
) {
  return {
    p_id: id,
    p_email: digest("address/" + email),
    p_code: digest("code/" + id + "/" + code),
    p_create: create,
  };
}
export function reviewKey(session: Session, request: object) {
  return digest("review/" + session.id + "/" + JSON.stringify(request));
}
