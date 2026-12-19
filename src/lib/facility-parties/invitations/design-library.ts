import { z } from "zod";
import { studioSchema, type Project } from "./studio";
import { confirmedThemeSchema } from "./theme-search";

export const libraryFrame = z.object({
  studio: studioSchema.optional(),
  confirmedTheme: confirmedThemeSchema.optional(),
  prompt: z.string().max(800).optional(),
  ideas: z.array(z.string().max(460)).max(5).optional(),
  sources: z.array(confirmedThemeSchema).max(3).optional(),
  cinematic: z.boolean().optional(),
  hiddenAge: z.number().int().min(1).max(99).optional(),
});
export type LibraryFrame = z.infer<typeof libraryFrame>;
export type LibraryRow = {
  id: string;
  title: string;
  kind: string;
  favorite: boolean;
  updated_at: string;
};
export function privateFreeLayout(p: Project): Project {
  const layers = p.layers.flatMap((layer) => {
    if (["image", "ink"].includes(layer.kind)) return [];
    if (
      layer.kind === "text" &&
      !/^\{(greeting|name|age|birthday|date|time|venue|address|contact|qr)\}$/.test(
        layer.text,
      )
    )
      return [];
    return [
      {
        ...layer,
        text: layer.kind === "text" ? layer.text : "",
        src: undefined,
        points: undefined,
        erasures: undefined,
      },
    ];
  });
  return studioSchema.parse({ ...p, layers });
}
