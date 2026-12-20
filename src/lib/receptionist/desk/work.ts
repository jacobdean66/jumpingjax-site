import { z } from "zod";
import {
  catalogDraftSchema,
  codeRepairDraftSchema,
} from "../../agent-manager/action-drafts";

export const copyFields = [
  "homeTitle",
  "homeDescription",
  "rentalsTitle",
  "rentalsDescription",
  "facilityPartiesTitle",
  "facilityPartiesDescription",
  "contactTitle",
  "contactDescription",
] as const;
export const cleanText = z
  .string()
  .trim()
  .min(1)
  .refine(
    (t) =>
      !/@|https?:|(?:\d[ ().-]?){7}|\b(?:password|bearer|secret|api key|credit card|sk-|ghp_)/i.test(
        t,
      ),
  );
export const copySchema = z
  .object({ field: z.enum(copyFields), replacement: cleanText.max(550) })
  .strict();
export const checkSchema = z.enum(["inventory", "calls", "website", "repairs"]);
export const toolSchema = z
  .object({
    name: cleanText.max(60),
    prompt: cleanText.max(300),
    checks: z.array(checkSchema).min(1).max(4),
  })
  .strict();
export const modes = z.enum(["ask", "repair", "catalog", "copy", "tool"]);
export type Mode = z.infer<typeof modes>;
export type Tool = z.infer<typeof toolSchema>;
export type Note = {
  id: number;
  kind: "note" | "tool";
  body: string;
  phone: number;
};
export function chooseMode(q: string): Mode {
  if (/\b(create|build|make|design)\b.*\b(tool|shortcut|diagnostic)\b/i.test(q))
    return "tool";
  if (
    /^(?:(?:please|jax|can you|could you)[, ]+)*(?:add|create|list|draft)\b.*\b(inventory|bounce house|slide|rental|inflatable|combo|obstacle course|yard game)\b/i.test(
      q,
    )
  )
    return "catalog";
  if (
    /\b(update|change|rewrite|replace|edit)\b.*\b(heading|headline|title|description|copy|text)\b/i.test(
      q,
    ) &&
    /\b(homepage|home page|rentals page|facility parties|contact page)\b/i.test(
      q,
    )
  )
    return "copy";
  if (
    /\b(fix|repair|debug)\b.*\b(page|code|website|site|layout|bug|button|checkout|dashboard)\b/i.test(
      q,
    )
  )
    return "repair";
  // An employee can report a concrete failure without using a coding command.
  if (
    /\b(?:admin|dashboard|website|page|button|link|print(?:ing)?|tabs?|checkout|form)\b/i.test(q) &&
    /\b(?:broken|does(?:n't|n’t| not) work|won['’]t (?:open|load|save|print)|keeps? (?:crashing|resetting|redirecting|freezing)|nothing happens|shows? (?:an? )?error|fails? to (?:open|load|save|print))\b/i.test(q) &&
    !/\b(?:no longer|fixed now|do not fix)\b/i.test(q)
  ) return "repair";
  return "ask";
}
export function proposal(mode: Mode, draft: unknown) {
  const schema = {
    repair: codeRepairDraftSchema,
    catalog: catalogDraftSchema,
    copy: copySchema,
    tool: toolSchema,
    ask: z.never(),
  }[mode];
  const parsed = schema.safeParse(draft);
  return parsed.success ? parsed.data : null;
}
export type Work = {
  catalog?: z.infer<typeof catalogDraftSchema>;
  repair?: z.infer<typeof codeRepairDraftSchema>;
  copy?: z.infer<typeof copySchema> & { before: string; revision: string };
  tool?: Tool;
};

// A repeat suggestion never runs a check without a click.
export function repeatedCheck(question: string, earlier: string[]) {
  const topics = [
    ["inventory", /\b(inventory|listings?|catalog)\b/i],
    ["website", /\b(website|deployments?|vercel|github|supabase)\b/i],
    ["calls", /\b(calls?|follow-ups?)\b/i],
    ["repairs", /\b(repairs?|code fix)\b/i],
  ] as const;
  return topics.find(
    ([, pattern]) =>
      pattern.test(question) &&
      earlier.filter((q) => pattern.test(q)).length >= 2,
  )?.[0];
}
