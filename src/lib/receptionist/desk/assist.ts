import { z } from "zod";

export const verbs = [
  "click",
  "fill",
  "select",
  "scroll up",
  "scroll down",
] as const;
export type Verb = (typeof verbs)[number];
export type Control = { label: string; verb: Verb; choices?: string[] };
export type View = {
  context: string;
  controls: Control[];
  image?: string;
  ticket?: string;
};
export type Step = { index: number; value: string };
export type Decision = { answer: string; step: Step | null };
export const restricted =
  /password|passcode|sign in|log ?in|log ?out|security code|one.time|verification code|card number|cvv|secret|access token|api key|command prompt|powershell|terminal|run as administrator/i;
const short = z.string().trim().min(1).max(130);
const control = z
  .object({
    label: short,
    verb: z.enum(verbs),
    choices: z.array(short).max(60).optional(),
  })
  .strict();
export const requestSchema = z
  .object({
    goal: z
      .string()
      .trim()
      .min(1)
      .max(650)
      .refine(
        (t) =>
          !restricted.test(t) && !/(?:\d[ -]?){10}|[\w.+-]+@[\w.-]+\./.test(t),
      ),
    context: z.string().max(2500),
    controls: z.array(control).max(120),
    previous: z.array(z.string().max(200)).max(8),
    image: z
      .string()
      .max(1000000)
      .regex(/^data:image\/jpeg;base64,\/9j\/[a-zA-Z0-9+/=]+$/)
      .optional(),
  })
  .strict();
export function allowed(c: Control | undefined, value: string) {
  if (
    !c ||
    restricted.test(c.label) ||
    typeof value !== "string" ||
    value.length > 400 ||
    /[\u0000-\u001f]|(?:\d[ -]?){10}/.test(value)
  )
    return false;
  if (c.verb === "select") return !!c.choices?.includes(value);
  return c.verb === "fill" || value === "";
}
export function decision(raw: unknown, controls: Control[]): Decision {
  const out = z
    .object({
      answer: z.string().trim().min(1).max(1600),
      draft: z
        .object({ index: z.number().int().positive(), value: z.string() })
        .strict()
        .nullable(),
    })
    .parse(raw);
  if (out.draft && !allowed(controls[out.draft.index - 1], out.draft.value))
    throw Error("Invalid target");
  return { answer: out.answer, step: out.draft };
}
