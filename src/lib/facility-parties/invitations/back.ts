import { z } from "zod";

export const backColors = {
  Berry: "#be185d",
  Ocean: "#0369a1",
  Violet: "#6d28d9",
  Forest: "#047857",
};
const line = (limit: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(limit)
    .regex(/^[^<>\r\n]+$/);
export const backSchema = z
  .object({
    layout: z.enum(["envelope", "simple"]).optional(),
    heading: line(30),
    message: line(80),
    color: z.enum(["Auto", "Berry", "Ocean", "Violet", "Forest"]),
  })
  .strict();
export type BackDesign = z.infer<typeof backSchema>;
export const defaultBack: BackDesign = {
  layout: "envelope",
  heading: "Who’s coming?",
  message: "RSVP, view the guest list and see who’s checked in!",
  color: "Auto",
};

const albumHeading = "Guest list & album";
const albumMessage =
  "See who’s checked in, share photos and watch the party video!";
export function printedBackDesign(
  design: BackDesign = defaultBack,
  enabled = false,
): BackDesign {
  return {
    ...design,
    heading:
      enabled && design.heading === defaultBack.heading
        ? albumHeading
        : design.heading,
    message:
      enabled && design.message === defaultBack.message
        ? albumMessage
        : design.message,
  };
}

// Store defaults without baking the current switch setting into a saved design.
export function editableBackDesign(
  design: BackDesign,
  enabled: boolean,
): BackDesign {
  return {
    ...design,
    heading:
      enabled && design.heading === albumHeading
        ? defaultBack.heading
        : design.heading,
    message:
      enabled && design.message === albumMessage
        ? defaultBack.message
        : design.message,
  };
}
