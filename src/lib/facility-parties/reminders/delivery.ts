import { createHmac, timingSafeEqual } from "node:crypto";
import { Resend } from "resend";
import { getResendFromAddress } from "@/lib/email/resend";
export function sign(value: string) {
  const key =
    process.env.INVITATION_THEME_TOKEN_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw Error("Unavailable");
  return createHmac("sha256", key)
    .update("party-reminders-v1:" + value)
    .digest("hex");
}
export function matches(value: string, expected: string) {
  return (
    Buffer.byteLength(value) === Buffer.byteLength(expected) &&
    timingSafeEqual(Buffer.from(value), Buffer.from(expected))
  );
}
export function code(seed: string, window: number) {
  return (parseInt(sign(seed + ":" + window).slice(0, 12), 16) % 1000000)
    .toString()
    .padStart(6, "0");
}
export async function email(
  to: string,
  subject: string,
  text: string,
  key: string,
) {
  if (!process.env.RESEND_API_KEY) throw Error("Email unavailable");
  const { error, data } = await new Resend(
    process.env.RESEND_API_KEY,
  ).emails.send(
    { from: getResendFromAddress(), to, subject, text },
    { idempotencyKey: key },
  );
  if (error || !data?.id) throw Error("Delivery failed");
}
