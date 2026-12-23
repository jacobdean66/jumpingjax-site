import { resizeLayer, studioSchema, type Project, type Layer } from "./studio";
import type { Advice } from "./correction";

function field(l: Layer) {
  return l.text.match(
    /^\{(name|age|greeting|birthday|date|time|venue|address|contact|qr)\}$/,
  )?.[1];
}

// Send geometry and semantic field names only. No layer contents, paths or booking data.
export function layoutContext(p: Project, selected: number) {
  const layers = p.layers.flatMap((l, index) =>
    l.hidden
      ? []
      : [
          {
            index,
            kind: l.kind,
            field: field(l),
            locked: l.locked || undefined,
            x: Math.round(l.x),
            y: Math.round(l.y),
            w: Math.round(l.w),
            h: Math.round(l.h),
            fill: l.fill,
            size: Math.round(l.size),
            ...(l.kind==="photo"?{opacity:l.opacity,cover:l.cover}:{}),
          },
        ],
  );
  const visible = layers.slice(0, 32);
  const target = layers.find((l) => l.index === selected);
  if (target && !visible.includes(target)) visible.push(target);
  return JSON.stringify({ paper: p.paper, selected, layers: visible });
}

export function previewEdits(p: Project, advice: Advice) {
  const layers = p.layers.slice();
  for (const { index, ...changes } of advice.changes) {
    const l = layers[index];
    if (!l || l.locked || l.hidden)
      throw Error("Choose a visible, unlocked layer and ask again.");
    if (
      changes.text !== undefined &&
      (l.kind !== "text" ||
        /\{(name|age|date|time|venue|address|contact|qr)\}/.test(l.text))
    )
      throw Error("Use Edit invitation details to change party information.");
    const resized = changes.w || changes.h ? resizeLayer(l, changes.w ?? l.w, changes.h ?? l.h) : {};
    const next = { ...l, ...resized, ...changes };
    if (next.x + next.w > 1200 || next.y + next.h > 800)
      throw Error(
        "That change would go outside the invitation. Ask for a smaller adjustment.",
      );
    layers[index] = next;
  }
  return studioSchema.parse({
    ...p,
    layers,
    ...(advice.paper ? { paper: advice.paper, gradient: undefined } : {}),
  });
}

export function focusPhoto(
  l: Layer,
  point: Advice["suggestions"][number],
  aspect: number,
) {
  const zoom = point.zoom;
  const ratio = l.stretch ? 1 : (aspect * l.h) / l.w;
  const pan = (coord: number, scale: number) =>
    zoom === 1
      ? 0
      : Math.min(
          1,
          Math.max(-1, ((1 - 2 * coord) * scale * zoom) / (zoom - 1)),
        );
  return {
    ...l,
    zoom,
    panX: pan(point.x, Math.min(1, ratio)),
    panY: pan(point.y, Math.min(1, 1 / ratio)),
  };
}
