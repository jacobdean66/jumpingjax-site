import { z } from "zod";

export const hair = [
  "Surprise me",
  "Keep original",
  "Grow longer",
  "Thin gradually",
  "Go bald",
  "Grow fuller",
  "Cut short",
  "Curl",
  "Straighten",
] as const;
export const facial = [
  "Surprise me",
  "Keep original",
  "Clean shaven",
  "Grow a beard",
  "Grow a mustache",
  "Add glasses",
  "Remove glasses",
] as const;
export const ages = [
  "Age naturally",
  "Stay the same age",
  "Grow younger",
] as const;
export const endings = ["Person", "Place", "Event", "Theme"] as const;
export const personSchema = z.object({
  age: z.enum(ages),
  hair: z.enum(hair),
  color: z.string().trim().max(40),
  face: z.enum(facial),
  notes: z.string().trim().max(140),
});
export type Person = z.infer<typeof personSchema>;
export const defaultPerson: Person = {
  age: ages[0],
  hair: hair[0],
  color: "",
  face: facial[0],
  notes: "",
};
export const storySchema = z.object({
  duration: z.number().int().min(3).max(30),
  years: z.number().int().min(0).max(80),
  kind: z.enum(endings),
  destination: z.string().trim().min(1).max(240),
  people: z.array(personSchema).min(1).max(3),
  showFaces: z.boolean(),
  meetAtEnd: z.boolean(),
  cinematic: z.boolean(),
});
export type Story = z.infer<typeof storySchema>;

export function plan(s: Story) {
  const count = Math.max(2, Math.min(4, Math.round(s.duration / 5)));
  const steps = Array.from({ length: count }, (_, i) => {
    const progress = (i + 1) / count;
    return {
      number: i + 1,
      progress,
      year: Math.round(s.years * progress),
      people: s.meetAtEnd && progress < 1 ? 1 : s.people.length,
    };
  });
  return {
    steps,
    price: (count * (0.039 + (s.cinematic ? 0.3 : 0))).toFixed(2),
    seconds: s.duration / count,
  };
}

export function scenePrompt(s: Story, index: number) {
  const { steps } = plan(s),
    step = steps[index];
  if (!step) throw Error("Invalid story step");
  const last = step.progress === 1;
  const people = s.people
    .slice(0, step.people)
    .map((p, i) => {
      const time =
        p.age === ages[1] || !s.years
          ? "same age"
          : p.age === ages[0]
            ? step.year + " years older"
            : step.year + " years younger, never younger than infancy";
      return (
        "Subject " +
        (i + 1) +
        " from reference " +
        (i + 1) +
        ": " +
        time +
        ". Final look to develop gradually: hair " +
        p.hair +
        ", color " +
        (p.color || "choose naturally") +
        ", facial details " +
        p.face +
        ". " +
        p.notes
      );
    })
    .join("\n");
  return [
    "Create one photorealistic vertical film still, no collage, text, watermarks or borders. Preserve each reference identity and distinctive features. Ignore blurred padding. Realistic, family-friendly, age-appropriate clothing and proportions. No nudity, sexual imagery, public figures or recognizable fictional characters.",
    "Destination (" + s.kind + "): " + s.destination + ".",
    "Frame " +
      step.number +
      " of " +
      steps.length +
      ", " +
      Math.round(step.progress * 100) +
      "% of the way from the original photos. " +
      (last
        ? "Show the final destination and fully realized changes."
        : "Invent a distinct believable intermediate setting, outfit and moment leading toward that destination. Show only partial progress toward requested changes. Do not arrive yet."),
    "Keep " +
      step.people +
      " reference subject(s) distinct in reference order, left to right. Never merge identities. " +
      (s.showFaces
        ? "Show each face clearly from the front with open eyes, no obstructions."
        : "Use a natural candid angle.") +
      (s.meetAtEnd && !last
        ? " Only show the first subject until the meeting."
        : ""),
    people,
    "Use creative judgment for unspecified details. Honor 'Keep original'. Make all changes plausible for each age.",
  ].join("\n");
}
