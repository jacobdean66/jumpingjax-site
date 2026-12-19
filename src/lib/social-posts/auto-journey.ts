import { directorSchema, shotBrief } from "./directed-journey";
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
export const skin = [
  "Natural aging",
  "More wrinkles",
  "Smoother skin",
  "Freckles",
  "Sun-kissed",
  "Age spots",
  "Keep original",
] as const;
export const presentation = [
  "Keep original",
  "Feminine",
  "Masculine",
  "Androgynous",
] as const;
export const endings = [
  "Person",
  "Place",
  "Theme",
  "Movie",
  "Event",
  "Game",
  "TV show",
  "Animation",
] as const;
const age = z.number().int().min(0).max(120);
export const personSchema = z.object({
  startAge: age,
  endAge: age,
  skin: z.enum(skin),
  gender: z.enum(presentation),
  ethnicity: z.string().trim().max(80),
  hair: z.enum(hair),
  color: z.string().trim().max(40),
  face: z.enum(facial),
  notes: z.string().trim().max(140),
});
export type Person = z.infer<typeof personSchema>;
export const defaultPerson: Person = {
  startAge: Number.NaN,
  endAge: Number.NaN,
  skin: skin[0],
  gender: presentation[0],
  ethnicity: "",
  hair: hair[0],
  color: "",
  face: facial[0],
  notes: "",
};
export const storySchema = z.object({
  duration: z.number().int().min(3).max(30),

  kind: z.enum(endings),
  destination: z.string().trim().min(1).max(240),
  people: z.array(personSchema).min(1).max(3),
  showFaces: z.boolean(),
  meetAtEnd: z.boolean(),
  cinematic: z.boolean(),
  director: directorSchema.optional(),
});
export type Story = z.infer<typeof storySchema>;

export function plan(s: Story) {
  const count =
    s.director?.scenes.length ??
    Math.max(2, Math.min(4, Math.round(s.duration / 5)));
  const steps = Array.from({ length: count }, (_, i) => {
    const progress =
      s.director && count > 1 ? i / (count - 1) : (i + 1) / count;
    return {
      number: i + 1,
      progress,
      ages: s.people.map((p) =>
        Math.round(p.startAge + (p.endAge - p.startAge) * progress),
      ),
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
      return (
        "Subject " +
        (i + 1) +
        " from reference " +
        (i + 1) +
        ": starting age " +
        p.startAge +
        ", show age " +
        step.ages[i] +
        " in this frame, ending age " +
        p.endAge +
        ". Final look to develop gradually: hair " +
        p.hair +
        ", color " +
        (p.color || "choose naturally") +
        ", facial details " +
        p.face +
        ", skin: " +
        p.skin +
        ", gender presentation: " +
        p.gender +
        (p.ethnicity.trim()
          ? ", imagined race or ethnicity transformation toward " +
            p.ethnicity.trim() +
            ". Use only the requested fictional appearance, with no caricature or stereotyped dress. Do not infer the original person's ethnicity."
          : ", preserve original complexion unless explicitly changed") +
        ". " +
        p.notes
      );
    })
    .join("\n");
  const direction = s.director
    ? shotBrief(s.director, index, s.destination)
    : null;
  return [
    direction && s.director
      ? "Create the opening frame of a " +
        s.director.look +
        " film shot. Vertical 9:16. Stage the people already in the setting, ready to act, with visible hands, space for movement and depth. No portrait backdrop."
      : s.kind === "Animation"
        ? "Create one original illustrated animation frame in a vertical composition."
        : "Create one vertical cinematic film still.",
    "No collage, text, watermarks or borders. Preserve each reference identity and distinctive features. Ignore blurred padding. Realistic, family-friendly, age-appropriate clothing and proportions. No nudity, sexual imagery, public figures or recognizable fictional characters.",
    "Destination (" + s.kind + "): " + s.destination + ".",
    direction
      ? "This scene takes place in " +
        direction.setting +
        ". Show the instant BEFORE this action: " +
        direction.action +
        ". Compose for a " +
        direction.scene.camera +
        " camera. Do not depict the outcome yet."
      : "",
    (["Movie", "Game", "TV show", "Animation"] as string[]).includes(s.kind)
      ? "Use this reference for atmosphere and genre only. Design an original setting, outfits and action, without recreating a specific scene, character or protected asset."
      : s.kind === "Person"
        ? "Show the reference subjects meeting at the destination, respecting the timing below. If no meeting portrait is supplied, use an original private fictional person."
        : "Let the destination guide setting, lighting and activity.",
    "Frame " +
      step.number +
      " of " +
      steps.length +
      ", " +
      Math.round(step.progress * 100) +
      "% of the way from the original photos. " +
      (direction
        ? last
          ? "Show the final location before the closing action."
          : "Use the specified setting and age for this scene."
        : last
          ? "Show the final destination and fully realized changes."
          : "Invent a distinct believable intermediate setting, outfit and moment leading toward that destination. Show only partial progress toward requested changes. Do not arrive yet."),
    "Keep " +
      step.people +
      " reference subject(s) distinct in reference order, left to right. Never merge identities. " +
      (direction && s.showFaces
        ? "Keep faces recognizable in motion; a natural three-quarter view is fine."
        : s.showFaces
          ? "Show each face clearly from the front with open eyes, no obstructions."
          : "Use a natural candid angle.") +
      (s.meetAtEnd && !last
        ? " Only show the first subject until the meeting."
        : ""),
    people,
    "Use creative judgment for unspecified details. Honor 'Keep original'. Make all changes plausible for each age.",
  ].join("\n");
}
