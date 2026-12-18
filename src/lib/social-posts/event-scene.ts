import { z } from "zod";

export const venues = [
  "High school football game",
  "School field day",
  "Church lawn",
  "Community park",
  "Backyard party",
  "Town festival",
  "Sports complex",
  "School gym",
  "Church hall",
  "Indoor party room",
  "Custom location",
] as const;
export const weather = [
  "Sunny",
  "Partly cloudy",
  "Overcast",
  "Golden hour",
  "Evening lights",
  "Light rain",
  "Snowfall",
] as const;
export const attendance = [
  "Setup only",
  "Small party",
  "Busy gathering",
  "Festival crowd",
] as const;
export const movement = [
  "Walk between activities",
  "Arrive and greet friends",
  "Cheer from the sidelines",
  "Line up for concessions",
  "Mingle at tables",
  "Mixed festival activity",
] as const;
export const zones = [
  "Left",
  "Right",
  "Near entrance",
  "Far side",
  "Center",
  "Service area",
] as const;
export const eventSchema = z.object({
  venue: z.enum(venues),
  weather: z.enum(weather),
  crowd: z.enum(attendance),
  flow: z.enum(movement),
  notes: z.string().max(280),
  locationRef: z.string().max(50),
  mainZone: z.enum(zones),
  extras: z
    .array(
      z.object({
        name: z.string().min(1).max(120),
        zone: z.enum(zones),
        quantity: z.number().int().min(1).max(12),
        reference: z.string().max(150),
      }),
    )
    .max(6),
});
export type EventScene = z.infer<typeof eventSchema>;
export function isIndoor(e: EventScene) {
  return ["School gym", "Church hall", "Indoor party room"].includes(e.venue);
}
export function pausedPlay(e: EventScene) {
  return !isIndoor(e) && ["Light rain", "Snowfall"].includes(e.weather);
}
export function eventDirection(
  e: EventScene,
  product: string,
  shot: {
    name: string;
    action: string;
    reaction: string;
    camera: string;
    cast: string;
    role: string;
    mood: string;
  },
  motion: boolean,
  adult: boolean,
  features: string,
) {
  const refs = e.extras.filter((x) => x.reference);
  const empty = e.crowd === "Setup only",
    wet = pausedPlay(e);
  const crowd = {
    "Setup only": "Empty event before guests arrive.",
    "Small party": "One or two families, about 6 guests.",
    "Busy gathering": "About 18 guests in small groups.",
    "Festival crowd":
      "About 35 guests distributed through foreground, middle and distance.",
  }[e.crowd];
  return [
    motion
      ? "Animate this exact event photograph in a single continuous five-second shot. Preserve the layout, weather, people and object count. No cuts, dissolves, duplicating, sliding feet or morphing."
      : "Create one seamless vertical 9:16 documentary event photograph, not a collage. Image 1 is the main rental reference. Replace its background completely." +
        (e.locationRef
          ? " Image 2 is the real venue. Match its architecture, landmarks and perspective, omitting identifiable people and signs."
          : " Invent a plausible generic location.") +
        (refs.length
          ? " Image " +
            (e.locationRef ? 3 : 2) +
            " is a reference sheet, left to right then top to bottom: " +
            refs.map((r) => r.name).join(", ") +
            ". Recreate these products without borders or labels."
          : ""),
    "Location: " +
      e.venue +
      ". " +
      e.notes +
      ". " +
      e.weather +
      (isIndoor(e) ? " seen outside only through windows. Dry interior." : "."),
    e.venue === "High school football game"
      ? "Community fan zone beyond the sidelines, distant field stripes, goalposts, bleachers and a game in progress, no team logos. Keep rentals and visitors off the playing field."
      : "",
    "Wide eye-level framing with one horizon, natural lens perspective, correct human scale, ground contact, realistic occlusion and consistent light, shadows and reflections. No graphics, captions, CGI look, public figures or recognizable fictional characters.",
    "Main attraction " +
      product +
      " at " +
      e.mainZone +
      ". Preserve its exact shape, colors, openings and markings. " +
      features,
    e.extras.length
      ? "Separate stations: " +
        e.extras
          .map((a) => a.quantity + " × " + a.name + " (" + a.zone + ")")
          .join("; ") +
        ". Keep aisles and exits clear. Separate games and food queues. Any generator belongs outdoors in an isolated fenced service area away from guests, openings and buildings, never indoors."
      : "Keep the venue uncluttered.",
    crowd,
    empty
      ? "No people anywhere."
      : e.flow +
        ". Fictional fully clothed people, varied poses and distinct outfits, faces distant. " +
        (motion
          ? "Several groups walk in different directions at natural speeds, arms swinging, while others pause, chat or gesture. Keep subjects visible through motion."
          : "Catch staggered mid-strides, conversations and natural candid gestures.") +
        " Active adult supervision. " +
        (adult
          ? "Separate adult turns only on permitted equipment."
          : "Adults stay off inflatables.") +
        " One seated feet-first rider and a clear landing on slides. No flips or collisions.",
    wet
      ? "Outdoor play is closed. No one on equipment. Keep guests under cover, machines powered down and protected."
      : empty
        ? "Show only the setup."
        : "Focus: " +
          shot.cast +
          ", " +
          shot.role +
          ", " +
          shot.mood +
          ". " +
          shot.action +
          ". " +
          shot.reaction,
    shot.name + ". Camera: " + shot.camera + ".",
  ]
    .filter(Boolean)
    .join(" ");
}
