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
