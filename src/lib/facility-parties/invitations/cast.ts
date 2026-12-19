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

export const themeCasts = z.array(z.object({
  theme: z.string().trim().min(1).max(160),
  names: castSchema,
}).strict()).min(1).max(3).refine(groups =>
  groups.reduce((count, group) => count + group.names.length, 0) <= 150
);
export type ThemeCast = z.infer<typeof themeCasts>[number];
export const castSelection = z.union([castSchema, themeCasts]);

export function castNames(selection: z.infer<typeof castSelection>) {
  return selection.flatMap(group => typeof group === "string" ? [group] :
    distinctCharacters(group.names).map(name => name + " (" + group.theme + ")"));
}

export function selectionDirection(selection: z.infer<typeof castSelection>) {
  if (!selection.length) return "";
  const names = distinctCharacters(castNames(selection));
  return [
    castDirection(names),
    "For every theme with a selection, include ONLY the listed characters from that theme, even if other characters appear in the reference or earlier directions. Preserve subjects from any other reference themes without a selection.",
    "Parentheses indicate which theme each character belongs to. Keep same-named characters from different themes distinct. Show them interacting in one shared scene.",
  ].join(" ");
}
