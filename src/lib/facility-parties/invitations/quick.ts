export function quickQuantity(value: string) {
  if (!/^\d+$/.test(value) || Number(value) < 1 || Number(value) > 200)
    return null;
  return Math.ceil(Number(value) / 4) * 4;
}

export function quickPalette(gender?: string | null) {
  switch (gender?.trim().toLowerCase()) {
    case "girl":
      return "pink, violet and teal";
    case "boy":
      return "blue, green and red";
    default:
      return "balanced theme-matched colors";
  }
}

export function protectedDesign(saved: Record<string, unknown> | null) {
  return (
    !!saved &&
    [
      "studio",
      "studioRevision",
      "approvedPrint",
      "customHeadline",
      "backDesign",
      "design",
    ].some((k) => saved[k] != null)
  );
}

export function mayGenerate(saved: Record<string, unknown> | null) {
  return (
    saved?.creationPreference !== "office_generic" &&
    !protectedDesign(saved) &&
    (!saved?.confirmedTheme || saved.autoArtwork === true)
  );
}

export function usableTheme(value: string) {
  const theme = value.trim();
  return (
    theme.length > 0 &&
    theme.length <= 160 &&
    !/^(?:t\.?\s*b\.?\s*[da]\.?|to be (?:determined|announced|decided)|undecided|unknown|n\/a|none|pending|[-?]+)$/i.test(
      theme,
    )
  );
}

export function generationState(
  saved: Record<string, unknown> | null,
  theme: string,
  state?: string,
) {
  const eligible = mayGenerate(saved);
  const busy = eligible && (state === "queued" || state === "working");
  return {
    busy,
    needsTheme: eligible && !usableTheme(theme),
    canGenerate: eligible && !busy && usableTheme(theme),
  };
}
