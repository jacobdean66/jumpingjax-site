import { randomUUID } from "node:crypto";
import { Resend } from "resend";
import type { SupabaseClient } from "@supabase/supabase-js";

import { getResendFromAddress } from "@/lib/email/resend";
import { isRestrictedEmailRuntime, outboundEmailKey } from "@/lib/email/staging-send-policy";
import { isValidEmailAddress } from "@/lib/email/address";
import { classifyEmailProviderError } from "@/lib/email/provider-error";
import type { BookingWorkflowKind } from "./workflow-state";

export type DurableEmailInput = {
  supabase: SupabaseClient;
  messageKey: string;
  kind: BookingWorkflowKind;
  bookingId: string;
  purpose: string;
  to: string;
  subject: string;
  text: string;
  html?: string;
};

export async function sendDurableBookingEmail(input: DurableEmailInput) {
  if (isRestrictedEmailRuntime() && !outboundEmailKey(input.to)) {
    return { error: { code: "staging_email_suppressed" } };
  }
  const row = {
    message_key: input.messageKey,
    booking_kind: input.kind,
    booking_id: input.bookingId,
    purpose: input.purpose,
    recipient: input.to,
    subject: input.subject,
    body: input.text,
    html_body: input.html ?? null,
  };
  const { error: insertError } = await input.supabase
    .from("booking_notification_outbox")
    .upsert(row, { onConflict: "message_key", ignoreDuplicates: true });
  if (insertError) {
    console.error("[booking-email] outbox write failed", { code: insertError.code });
    return { error: { code: "outbox_write_failed" } };
  }

  const { data: stored, error: readError } = await input.supabase
    .from("booking_notification_outbox")
    .select("status,recipient,subject,body,html_body,purpose")
    .eq("message_key", input.messageKey)
    .single();
  if (readError || !stored) return { error: { code: "outbox_read_failed" } };
  if (stored.status === "sent") return { error: null, alreadySent: true };

  if (stored.purpose !== input.purpose) return { error: { code: "outbox_purpose_conflict" } };
  const receipt = stored.purpose === "payment_receipt";
  const claim = receipt ? randomUUID() : null;
  if (claim) {
    // Exactly one worker may contact the provider for a logical receipt.
    const { data: won, error } = await input.supabase.from("booking_notification_outbox")
      .update({ receipt_claim: claim, updated_at: new Date().toISOString() })
      .eq("message_key", input.messageKey).eq("purpose", "payment_receipt")
      .neq("status", "sent").is("receipt_claim", null).select("message_key").maybeSingle();
    if (error) return { error: { code: "receipt_claim_failed" } };
    if (!won) {
      const current = await input.supabase.from("booking_notification_outbox")
        .select("status").eq("message_key", input.messageKey).single();
      if (current.data?.status === "sent") return { error: null, alreadySent: true };
      return { error: { code: "receipt_in_progress_or_held" } };
    }
  }

  if (!isValidEmailAddress(stored.recipient)) {
    await mark(input.supabase, input.messageKey, "failed", "customer_email_invalid", claim);
    return { error: { code: "customer_email_invalid" } };
  }

  const apiKey = outboundEmailKey(stored.recipient);
  if (!apiKey) {
    const code = isRestrictedEmailRuntime() ? "staging_email_suppressed" : "email_not_configured";
    await mark(input.supabase, input.messageKey, "failed", code, claim);
    return { error: { code } };
  }

  const resend = new Resend(apiKey);
  // Freeze the payload and key for every attempt, including ambiguous timeouts.
  const payload = {
    from: getResendFromAddress(), to: stored.recipient,
    subject: stored.subject, text: stored.body,
    ...(stored.html_body ? { html: stored.html_body } : {}),
  };
  for (let attempt = 0; attempt < 3; attempt++) {
    let failure = { code: "email_network_error", retryable: true };
    let delayMs = 1000 * (attempt + 1);
    try {
      const result = await resend.emails.send(payload, { idempotencyKey: input.messageKey });
      if (!result.error && result.data?.id) {
        const saved = await mark(input.supabase, input.messageKey, "sent", null, claim);
        return saved ? { error: null } : { error: { code: "email_status_write_failed" } };
      }
      failure = classifyEmailProviderError(result.error ?? {});
      const retryAfter = Number(result.headers?.["retry-after"]);
      if (Number.isFinite(retryAfter) && retryAfter > 0) delayMs = Math.max(delayMs, retryAfter * 1000);
      console.error("[booking-email] provider rejected send", {
        kind: input.kind, bookingId: input.bookingId,
        code: failure.code, status: result.error?.statusCode ?? null,
      });
    } catch {
      console.error("[booking-email] provider request failed", { code: failure.code });
    }
    if (claim) {
      // Uncertain acceptance must be reconciled, even after a worker restart.
      const definite = ["email_authentication_failed", "email_sender_not_authorized",
        "email_invalid_payload", "email_quota_exceeded", "email_rate_limited"].includes(failure.code);
      const saved = await mark(input.supabase, input.messageKey, "failed", failure.code, claim, !definite);
      return { error: { code: !saved ? "email_status_write_failed" :
        definite ? failure.code : "receipt_reconciliation_required" } };
    }
    await mark(input.supabase, input.messageKey, "failed", failure.code);
    if (!failure.retryable || attempt === 2 || delayMs > 5000) return { error: { code: failure.code } };
    await new Promise(resolve => setTimeout(resolve, delayMs));
  }
  return { error: { code: "email_delivery_failed" } };
}

async function mark(
  supabase: SupabaseClient,
  messageKey: string,
  status: "sent" | "failed",
  errorClass: string | null,
  claim: string | null = null,
  hold = false,
) {
  const now = new Date().toISOString();
  const { data } = await supabase
    .from("booking_notification_outbox")
    .select("attempt_count")
    .eq("message_key", messageKey)
    .single();
  const update = supabase
    .from("booking_notification_outbox")
    .update({
      status,
      ...(claim ? { receipt_claim: hold ? claim : null } : {}),
      attempt_count: Number(data?.attempt_count ?? 0) + 1,
      last_error_class: errorClass,
      last_attempted_at: now,
      sent_at: status === "sent" ? now : null,
      updated_at: now,
    })
    .eq("message_key", messageKey);
  const { data: changed, error } = claim
    ? await update.eq("receipt_claim", claim).select("message_key")
    : await update;
  if (claim && (!Array.isArray(changed) || changed.length !== 1)) return false;
  if (error) console.error("[booking-email] status write failed", { code: error.code });
  return !error;
}
