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
  return prompt.replace(/Use the start of this action as the pose\.[\s\S]*?(?=Use fictional fully clothed children)/,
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
