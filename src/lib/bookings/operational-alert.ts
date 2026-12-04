import { Resend } from "resend";

import { getResendFromAddress } from "@/lib/email/resend";
import { outboundEmailKey } from "@/lib/email/staging-send-policy";
import type { BookingWorkflowKind, WorkflowStep } from "./workflow-state";

export async function sendBookingOperationalAlert(input: {
  kind: BookingWorkflowKind;
  bookingId: string;
  step: WorkflowStep | "pending_24h" | "pending_48h";
  safeErrorClass: string;
}) {
  const apiKey = outboundEmailKey("jacobdean1166@gmail.com");
  if (!apiKey) return false;
  try {
    const resend = new Resend(apiKey);
    const { error } = await resend.emails.send(
      {
        from: getResendFromAddress(),
        to: "jacobdean1166@gmail.com",
        subject: `Jumping Jax booking workflow needs attention: ${input.step}`,
        text: [
          "A booking integration requires operator attention.",
          `Booking type: ${input.kind}`,
          `Booking reference: ${input.bookingId}`,
          `Workflow step: ${input.step}`,
          `Safe error class: ${input.safeErrorClass}`,
          "Review the authenticated admin dashboard. No approval credentials are included in this alert.",
        ].join("\n"),
      },
      {
        // Include safeErrorClass so a later distinct failure class can still alert,
        // while unchanged repeats of the same failure are suppressed by Resend.
        idempotencyKey: `alert-${input.kind}-${input.bookingId}-${input.step}-${input.safeErrorClass}-v1`,
      },
    );
    return !error;
  } catch {
    return false;
  }
}
