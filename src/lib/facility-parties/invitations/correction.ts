import { z } from "zod";

const plainText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .refine(
      (value) =>
        !/[<>]|\bBearer\s|\bsk-[\w-]+|(?:password|api[_ -]?key|access[_ -]?token|secret)\s*[:=]/i.test(
          value,
        ),
      "Use plain wording without credentials.",
    );
export const invitationHeadlineSchema = plainText(100);
const context = z
  .object({
    theme: z.string().trim().max(160),
    history: z
      .array(
        z
          .object({ request: plainText(800), reply: z.string().max(1400) })
          .strict(),
      )
      .max(4),
    editCard: z.boolean().optional(),
    layout: z.string().max(5000).optional(),
  })
  .strict();
export const correctionRequestSchema = z
  .object({
    message: plainText(800).min(1),
    assistant: context.optional(),
    image: z
      .string()
      .max(1_000_000)
      .regex(/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/)
      .optional(),
  })
  .strict()
  .refine((value) => Boolean(value.assistant) || value.message.length >= 3);
export const correctionPlanSchema = z
  .object({
    headline: invitationHeadlineSchema.nullable(),
    optionIndex: z.number().int().min(0).max(2).nullable(),
    artworkQuery: plainText(160).min(1).nullable(),
    explanation: plainText(400).min(1),
  })
  .strict();
export type InvitationCorrectionPlan = z.infer<typeof correctionPlanSchema>;
export const correctionSaveSchema = z
  .object({
    baseRevision: z.string().regex(/^[a-f0-9]{64}$/),
    headline: invitationHeadlineSchema,
    optionIndex: z.number().int().min(0).max(2),
    sourceText: z.string().trim().min(1).max(160),
    confirmationToken: z.string().min(1).max(18000).optional(),
  })
  .strict();

export function invitationCorrectionHref(message: string, bookingId?: string) {
  const parsed = correctionRequestSchema.safeParse({ message });
  const query = parsed.success
    ? `?correction=${encodeURIComponent(parsed.data.message)}`
    : "";
  return (
    (bookingId
      ? `/admin/facility/${encodeURIComponent(bookingId)}/invitations`
      : "/admin/front-desk/invitations") + query
  );
}

export function isInvitationCorrectionRequest(message: string) {
  return (
    /\b(?:invitations?|invites?)\b/i.test(message) &&
    /\b(fix|correct|change|revise|update|repair|redo|replace|edit|delegate)\b/i.test(
      message,
    ) &&
    !/\b(code|coding|api|crash(?:es|ing)?)\b/i.test(message) &&
    !/^\s*(?:do not|don't|never)\b/i.test(message)
  );
}

export type AssistantContext = z.infer<typeof context>;
const hex = z.string().regex(/^#[0-9a-f]{6}$/i);
const focusPoint = z
  .object({
    subject: plainText(100).min(1),
    reason: plainText(220).min(1),
    x: z.number().min(0).max(1),
    y: z.number().min(0).max(1),
    zoom: z.number().min(1).max(4),
  })
  .strict();
export const adviceSchema = z
  .object({
    reply: plainText(800).min(1),
    artDirection: plainText(600).min(1).nullable().optional(),
    cover: z.boolean().optional(),
    opacity: z.number().min(.05).max(1).nullable().optional(),
    suggestions: z.array(focusPoint).max(3).default([]),
    search: plainText(160).min(2).nullable().optional(),
    paper: hex.nullable().optional(),
    changes: z
      .array(
        z
          .object({
            index: z.number().int().min(0).max(79),
            fill: hex.optional(),
            size: z.number().min(8).max(320).optional(),
            x: z.number().min(0).max(1190).optional(),
            y: z.number().min(0).max(790).optional(),
            w: z.number().min(10).max(1200).optional(),
            h: z.number().min(10).max(800).optional(),
            rotation: z.number().min(-180).max(180).optional(),
            bold: z.boolean().optional(),
            text: plainText(160).min(1).optional(),
          })
          .strict(),
      )
      .max(12)
      .default([]),
  })
  .strict();
export type Advice = z.infer<typeof adviceSchema>;
