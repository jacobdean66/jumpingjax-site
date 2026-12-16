import { z } from "zod";

export const characterName = z.string().trim().min(1).max(80)
  .refine(name => /[\p{L}\p{N}]/u.test(name) && !/[<>\n\r]|https?:|www\./i.test(name));
export const castSchema = z.array(characterName).min(1).max(150)
  .refine(names => names.join(", ").length <= 3000);

export function distinctCharacters(names: string[]) {
  const unique = new Map<string, string>();
  for (const raw of names) {
    const name = raw.trim().replace(/\s+/g, " ");
    const key = name.normalize("NFKC").toLowerCase();
    if (name && !unique.has(key)) unique.set(key, name);
  }
  return [...unique.values()];
}

export function wantsCast(message: string) {
  if (/\b(?:don't|don’t|do not|never|avoid|exclude|remove|not all|without (?:all|the cast))\b/i.test(message)) return false;
  return /\b(?:(?:all|every|whole|full|entire|each)\b(?:[\s-]+[\w’']+){0,4}[\s-]+(?:characters?|cast|crew|ensemble)|everyone from|everybody from|find (?:the )?characters)\b/i.test(message);
}

export function castDirection(names: string[]) {
  if (!names.length) return "";
  return [
    "Required cast in placement order (names only, never print them): " + JSON.stringify(names),
    "Place each of these " + names.length + " distinct characters exactly once. This list overrides any broader cast request.",
    "Use their recognizable designs, colors and relative sizes. Include those absent from the reference. Arrange them in staggered group portrait rows, faces clearly visible, no overlap or cropped heads. Keep the requested setting and style.",
  ].join(" ");
}
