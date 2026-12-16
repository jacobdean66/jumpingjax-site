import { layer, starter, studioSchema, type Project } from "./studio";
import { previewEdits } from "./visual-edits";
import type { Advice } from "./correction";

// The model can also supply these instructions for paraphrases and follow-ups.
export function explicitBackdrop(message: string) {
  if (isAdviceOnly(message)) return null;
  const text = message.toLowerCase().replace(/back[ -]ground/g, "background");
  if (
    /\b(?:don't|do not|never|avoid|without|should i|what if|how do)\b/.test(
      text,
    )
  )
    return null;
  const cover =
    /\b(?:whole|entire|full)\s+(?:card|invitation|invite)|full[ -]bleed|edge[ -]to[ -]edge/.test(
      text,
    ) && /\b(?:picture|photo|artwork|image|background)\b/.test(text);
  if (!cover) return null;
  const percent = text.match(
    /\b(100|\d{1,2})\s*%\s*(transparent|transparency|opaque|opacity)?/,
  );
  const opacity = percent
    ? Math.max(
        0.05,
        percent[2]?.startsWith("transparen")
          ? 1 - Number(percent[1]) / 100
          : Number(percent[1]) / 100,
      )
    : /see[ -]through|translucent|transparent|faded|watermark/.test(text)
      ? 0.38
      : 0.55;
  const redraw =
    /\b(?:change|replace|swap|redraw|redo|reinvent|remix)\b.{0,30}\b(?:characters?|subjects?|scene|scenery|cast)\b/.test(
      text,
    );
  return { cover, opacity, redraw };
}

export function isAdviceOnly(message: string) {
  return (
    /^\s*(?:suggest|explain|tell me|describe|what|why|which|how|should|give me (?:some |five |5 )?(?:ideas|suggestions))\b/i.test(
      message,
    ) ||
    /\b(?:don['’]t|do not|never) (?:generate|change|replace|redraw|edit|alter|touch) (?:the |my |this |any )?(?:artwork|photo|picture|image|scene|characters?)\b/i.test(
      message,
    )
  );
}

// Keep explicit composition requests actionable even when the vision model
// returns only a suggestion. The fallback never forwards booking data.
export function resolveCommand(message: string, advice: Advice): Advice {
  if (isAdviceOnly(message)) return { ...advice, artDirection: null };
  const backdrop = explicitBackdrop(message);
  if (!backdrop) return advice;
  return {
    ...advice,
    cover: true,
    opacity: backdrop.opacity,
    artDirection:
      advice.artDirection?.trim() ||
      (backdrop.redraw
        ? "Reinvent the characters, poses and background within this theme, with a new composition and setting."
        : null),
  };
}

export function wantsCardEdit(message: string) {
  if (/^\s*(?:search|find|look for|use this picture)\b/i.test(message))
    return false;
  return (
    !!explicitBackdrop(message) ||
    /\b(characters?|scene|illustration|draw|paint|generate|recreate|replace|back\s?ground|opacity|transparen\w*|contrast|font|colors?|colours?|lighting|larger|smaller|bigger|darker|brighter|move|resize|crop|redesign|regenerate|redraw|remix|reimagine|whole card|entire invitation|whole invitation|change (?:the |my )?(?:picture|artwork|image)|edit (?:the |my )?(?:picture|artwork|image))\b/i.test(
      message,
    )
  );
}

export function editableLayout(p?: Project) {
  return p ?? starter();
}

export function commandLayout(p: Project, advice: Advice, custom: boolean) {
  const changes = advice.cover
    ? advice.changes.filter((c) => p.layers[c.index]?.kind !== "photo")
    : advice.changes;
  const edited =
    changes.length || advice.paper
      ? previewEdits(p, { ...advice, changes })
      : p;
  if (!advice.cover && advice.opacity == null) return edited;
  const photo = edited.layers.find((l) => l.kind === "photo" && !l.hidden);
  if (photo?.locked)
    throw Error("Unlock the main photo in the designer before changing it.");
  if (!advice.cover) {
    if (!photo) throw Error("Add a main photo to adjust its opacity.");
    return studioSchema.parse({
      ...edited,
      layers: edited.layers.map((l) =>
        l === photo ? { ...l, opacity: advice.opacity } : l,
      ),
    });
  }
  const backdrop = layer("photo", {
    x: 0,
    y: 0,
    w: 1200,
    h: 800,
    cover: true,
    opacity: advice.opacity ?? 0.42,
  });
  // Standard designs use a blank starter photo mat. Keep staff-created layers.
  const rest = edited.layers.filter((l, i) => {
    const mat =
      i === 0 &&
      l.kind === "ellipse" &&
      !l.locked &&
      l.x === 710 &&
      l.y === 40 &&
      l.w === 450 &&
      l.h === 450 &&
      l.opacity === 0.8 &&
      l.fill === "#ffffff";
    return l !== photo && !mat && (custom || l.kind !== "star");
  });
  return studioSchema.parse({
    ...edited,
    ...(!custom && !advice.paper
      ? { paper: "#ffffff", gradient: undefined }
      : {}),
    layers: [
      backdrop,
      ...rest.map((l) =>
        l.kind === "text" && !l.locked && !custom
          ? {
              ...l,
              fill: advice.changes.some(
                (c) => edited.layers[c.index] === l && c.fill,
              )
                ? l.fill
                : "#102442",
              outline: 3,
              stroke: "#ffffff",
            }
          : l,
      ),
    ],
  });
}

// A literal slider value needs no vision request. Leave compound edits to the agent.
export function opacityPreview(message: string): Advice | undefined {
  const match = message
    .trim()
    .match(
      /^(?:(?:set|change|make) )?(?:the )?(?:(?:picture|image|photo|background) )?(opacity|transparency) (?:to )?(100|[0-9]{1,2})\s*%[.!]?$/i,
    );
  if (!match) return;
  const percent =
    match[1].toLowerCase() === "opacity"
      ? Number(match[2])
      : 100 - Number(match[2]);
  if (percent < 5) return;
  return {
    opacity: percent / 100,
    reply: "Previewing the picture at " + percent + "% opacity.",
    changes: [],
    suggestions: [],
  };
}
