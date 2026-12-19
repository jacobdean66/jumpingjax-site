import { z } from "zod";

export const cameras = {
  Follow:
    "Track alongside the subject as they move across the environment; keep the subject in focus.",
  "Push in": "Dolly forward from a medium shot to the subject's expression.",
  Reveal: "Pull back from the subject to reveal the scale of the surroundings.",
  Orbit:
    "Arc around the subject by a quarter turn with strong foreground parallax.",
  Handheld: "Use a restrained handheld tracking shot at eye level.",
  Locked:
    "Hold a steady wide shot while the performers move through the frame.",
};
export const looks = [
  "Live action",
  "Adventure film",
  "Warm home movie",
  "Dreamlike fantasy",
  "Watercolor animation",
  "Stop motion",
  "Graphic novel",
  "Noir",
] as const;
export const directionSchema = z.object({
  setting: z.string().trim().max(180),
  action: z.string().trim().max(260),
  camera: z.enum(
    Object.keys(cameras) as [keyof typeof cameras, ...(keyof typeof cameras)[]],
  ),
  seconds: z.number().int().min(3).max(8),
});
export const directorSchema = z.object({
  look: z.enum(looks),
  ending: z.string().trim().max(240),
  scenes: z.array(directionSchema).min(1).max(4),
});
export type Direction = z.infer<typeof directionSchema>;
export type Director = z.infer<typeof directorSchema>;
export const templates = {
  Journey: [
    [
      "A familiar starting place",
      "Discover a clue to the destination and rush out carrying it.",
      "Follow",
    ],
    [
      "On the way",
      "Push through a moving crowd and spot the destination beyond it.",
      "Handheld",
    ],
    [
      "",
      "Step into the destination, look around in wonder and turn to the camera.",
      "Reveal",
    ],
  ],
  Reunion: [
    [
      "A quiet room",
      "Unfold an old letter, smile and reach for a suitcase.",
      "Push in",
    ],
    [
      "A station platform",
      "Hurry off the train and search the platform, waving excitedly.",
      "Follow",
    ],
    ["", "Run to meet the others, embrace and laugh together.", "Orbit"],
  ],
  Adventure: [
    [
      "At the edge of a forest",
      "Unroll a map as the wind lifts its corners and point toward a hidden trail.",
      "Push in",
    ],
    [
      "A narrow canyon",
      "Leap over a stream, splash water and race up the bank.",
      "Follow",
    ],
    [
      "",
      "Climb the last few steps and raise both arms as the view opens up.",
      "Reveal",
    ],
  ],
  Celebration: [
    [
      "Backstage",
      "Adjust an outfit, breathe in and part the curtain.",
      "Push in",
    ],
    ["", "Step into the spotlight and spin as confetti falls.", "Orbit"],
  ],
} as const;
export function preset(name: keyof typeof templates): Direction[] {
  return templates[name].map(([setting, action, camera]) => ({
    setting,
    action,
    camera,
    seconds: 5,
  }));
}
export function shotBrief(d: Director, i: number, place: string) {
  const scene = d.scenes[i];
  if (!scene) throw Error("Invalid scene number");
  const last = i === d.scenes.length - 1;
  const setting =
    scene.setting ||
    (last ? place : "Invent a distinct stop on the way to " + place);
  const action =
    scene.action ||
    "Invent one purposeful physical action that moves the story forward.";
  return { last, setting, action, scene };
}
export function motionPrompt(d: Director, i: number, place: string) {
  const { scene, action, setting, last } = shotBrief(d, i, place);
  return [
    "Animate the supplied opening frame as a continuous shot. Start the action immediately. Preserve the cast, ages, outfits and identities. Keep the shot family friendly with original characters and scenery.",
    "Visual style: " +
      d.look +
      ". Location: " +
      setting +
      ". Action: " +
      action,
    cameras[scene.camera],
    "Use coordinated full-body motion, realistic contact with objects, shifting shadows, physical reactions and movement in the surroundings. No dissolves, fades, morphs, slideshows, still poses, cuts or text.",
    last
      ? "End at " +
        place +
        ". Last beat: " +
        (d.ending ||
          "Complete the action and settle into a clear, memorable closing composition.")
      : "End on an action that can cut to the next scene.",
  ].join("\n");
}
