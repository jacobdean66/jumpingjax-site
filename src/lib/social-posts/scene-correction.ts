import { readStyle, locationTag } from "./scene-ideas";
const marker = "\n\nScene corrections:\n";
export const correctionLimit = 1000;

export function sceneCorrection(prompt?: string | null) {
  const value = prompt ?? "";
  const start = value.indexOf(marker);
  return start < 0 ? "" : value.slice(start + marker.length).trim();
}

export function reviseScenePrompt(prompt: string, notes: string) {
  const base = prompt.split(marker)[0].trim();
  return notes.trim() ? base + marker + notes.trim() : base;
}

// Keep the stored brief intact so clearing the notes can restore the original scene.
export function correctedImageDirection(prompt: string) {
  if (!sceneCorrection(prompt)) return prompt;
  const { cartoon, notes } = readStyle(sceneCorrection(prompt));
  let direction = cartoon ? prompt.replace("realistic vertical commercial photograph", "vertical original cel-shaded cartoon illustration with bold outlines and vivid flat colors") : prompt;
  if (!notes) return direction;
  if (notes.startsWith(locationTag)) {
    direction = direction.replace("Set the pictured inflatable on a level grassy lawn in daylight.", "Use the rental setting below.")
      .replace("rainbow pennants and a cake table beyond the play zone", "rainbow pennants beyond the play zone");
  }
  return direction.replace(/Use the start of this action as the pose\.[\s\S]*?(?=Use fictional fully clothed children)/,
    "Show the start of the corrected action. Preserve everything else in the reference, including safe play and clear exits. ");
}

export function samePostFrame(url: string | null, id: string, supabaseUrl?: string) {
  if (!url || !supabaseUrl) return false;
  try {
    const parsed = new URL(url);
    const prefix = "/storage/v1/object/public/social-media/" + id + "/";
    return parsed.protocol === "https:" && parsed.origin === new URL(supabaseUrl).origin &&
      !parsed.username && !parsed.password && !parsed.search && !parsed.hash &&
      parsed.pathname.startsWith(prefix) && /^image-\d+\.(jpg|jpeg|webp|png)$/i.test(parsed.pathname.slice(prefix.length));
  } catch { return false; }
}

// A reusable starting point for this venue's empty play-floor photograph.
const legacyGroup = [
  "Show exactly seven fictional children of similar age, fully clothed in distinct bright outfits and socks, with one supervising adult.",
  "Two children bounce gently behind the purple castle mesh. One slides feet first, seated on the left slide. Two wait beside it, clear of the landing. Two clap on the colorful mats. The adult watches from the side.",
  "Keep the real room, red ramp, yellow and black inflatable on the right, equipment, colors and mat pattern intact. Frame at child height in portrait, with most of the picture filled by play and very little bare ceiling or gray floor.",
  "Keep the party pennants high and the play area clear. Bright indoor light, crisp limbs, natural proportions, contact shadows and believable depth. No blur, duplicate people, extra limbs, floating feet, added signs or close-up faces.",
].join(" ");

export const birthdayGroup = "Seven fictional kids in different bright shirts and socks. Two are mid-hop, three clap, and two cheer. One adult watches from the side.";

export function roomNotes(notes: string) {
  return notes.replace(legacyGroup, birthdayGroup);
}
