import { worlds } from "./creative";
export type MediaKind = "image" | "video" | "audio" | "concept";
export type Item = {
  id: string;
  title: string;
  kind: MediaKind;
  origin: string;
  url?: string | null;
  prompt?: string | null;
  campaign?: string | null;
  created_at?: string;
  post?: string;
  storage_path?: string | null;
  metadata?: Record<string, unknown>;
};
export type Feedback = {
  vote: number;
  views: number;
  responses: number;
  inquiries: number;
  bookings: number;
  spend: number;
  notes: string;
};
export type Job = {
  id: string;
  title: string;
  state: string;
  engine: string;
  duration: number;
  estimate: number | null;
  created_at: string;
  detail?: string;
  link?: string;
  source_id?: string;
  prompt?: string;
  campaign?: string;
};
export type Summary = {
  id: string;
  title: string;
  status: string;
  campaign_id: string | null;
  posted_at: string | null;
  scheduled_for: string | null;
  media_type: string;
  caption: string | null;
};
export type Desk = {
  items: Item[];
  jobs: Job[];
  feedback: Record<string, Feedback>;
  posts: Summary[];
  warnings: string[];
  archive: boolean;
};
export const emptyFeedback: Feedback = {
  vote: 0,
  views: 0,
  responses: 0,
  inquiries: 0,
  bookings: 0,
  spend: 0,
  notes: "",
};
export const quickProfiles = [
  "Economy",
  "Standard",
  "Photorealistic",
  "Cinematic",
  "Best available",
  "Advanced",
] as const;
export const engines = [
  "Wan Fast",
  "Seedance 720p",
  "Kling Master",
  "Nano Banana",
] as const;
export type Engine = (typeof engines)[number];
export function chooseProfile(
  mode: string,
  custom: Engine,
  seconds: number,
  image: boolean,
) {
  const engine: Engine = image
    ? "Nano Banana"
    : mode === "Economy"
      ? "Wan Fast"
      : mode === "Advanced"
        ? custom
        : mode === "Standard"
          ? "Seedance 720p"
          : "Kling Master";
  const duration =
    engine === "Nano Banana"
      ? 0
      : engine === "Wan Fast"
        ? 5
        : seconds === 10
          ? 10
          : 5;
  const estimate =
    engine === "Nano Banana"
      ? 0.039
      : engine === "Wan Fast"
        ? 0.05
        : Math.round(
            (engine === "Seedance 720p" ? 0.06 : 0.28) * duration * 100,
          ) / 100;
  return { engine, duration, estimate };
}
export const briefs = [
  {
    name: "Friday night fan zone",
    campaign: "schools-daycares",
    text: "A high school football game under stadium lights. Outside the sidelines a parent carries popcorn past the featured rental. Families walk in small groups. Finish with the bleachers behind the full attraction.",
  },
  {
    name: "Church family night",
    campaign: "church-events",
    text: "Golden hour on a church lawn. A volunteer waves a family toward a concession tent, with cornhole well away from the inflatable entrance. Hold a wide view of the supervised play area.",
  },
  {
    name: "The parent who said no",
    campaign: "birthday-parties",
    text: "At an indoor Jumping Jax birthday party a parent claims to be watching, taps one foot and joins a goofy dance on the open mat. Keep the actual room and equipment unchanged.",
  },
  {
    name: "Greenwood splash forecast",
    campaign: "summer-water-slides",
    text: "Bright summer backyard in Greenwood, South Carolina. Show a single seated feet-first rider on a visible water slide with a clear landing. An adult on the sideline reacts to the splash like a weather reporter.",
  },
  {
    name: "The quiet reveal",
    campaign: "backyard-fun",
    text: "A slow camera move at a backyard party reveals the real rental behind a line of balloons. Natural breeze, realistic scale and contact shadows. No people, letters or logos.",
  },
  {
    name: "Field day finals",
    campaign: "schools-daycares",
    text: "Two teachers off the course compete to give the most dramatic victory pose at a school field day. Supervised children cheer from clear ground. Keep all exits open.",
  },
];
export function rankedBriefs(
  items: Item[],
  feedback: Record<string, Feedback>,
  posts: Summary[],
) {
  const score = (c: string) =>
    items
      .filter((i) => i.campaign === c)
      .reduce((a, i) => {
        const f = feedback[i.id];
        return f
          ? a +
              f.vote * 3 +
              Math.min(8, f.bookings * 2 + f.inquiries) +
              Math.min(2, (f.responses / Math.max(1, f.views)) * 10) -
              Math.min(2, f.spend / Math.max(10, 10 * f.bookings))
          : a;
      }, 0) - posts.slice(0, 5).filter((x) => x.campaign_id === c).length;
  return [...briefs].sort((a, b) => score(b.campaign) - score(a.campaign));
}
export function shotPrompt(text: string, mode: string) {
  const themes = /^Creative theme — (.+)\n/.exec(text)?.[1].split(" + ");
  const premises = themes
    ? worlds
        .filter((w) => themes.includes(w[0]) && !text.includes(w[2]))
        .map((w) => w[2])
    : [];
  return [
    text.trim(),
    ...premises,
    mode === "Cinematic"
      ? "A controlled tracking shot, cinematic depth and a steady finish."
      : mode === "Photorealistic"
        ? "Candid documentary photography with natural light and realistic movement."
        : "Natural commercial photography.",
    "Keep the exact Jumping Jax attraction, its real proportions and visible features. No added text, logos, public figures or recognizable fictional characters. Fictional fully clothed guests only, distant faces, active adult supervision. Adults off play equipment. Clear exits, seated feet-first turns on slides, no stunts.",
  ].join(" ");
}
export function frameTime(value: number, duration: number) {
  return Math.max(
    0,
    Math.min(Math.max(0, duration - 0.05), (duration * value) / 100),
  );
}
export function resultScore(f: Feedback) {
  return (
    f.bookings * 100 +
    f.inquiries * 5 +
    f.vote +
    f.responses / Math.max(1, f.views)
  );
}
