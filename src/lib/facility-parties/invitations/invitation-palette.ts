import { contrastRatio } from "./contrast";
import type { ConfirmedInvitationTheme } from "./theme-search";

function mix(color: string, target: number, amount: number) {
  return color.replace(/[0-9a-f]{2}/gi, part =>
    Math.round(parseInt(part, 16) * (1 - amount) + target * amount).toString(16).padStart(2, "0"));
}

/** Keep the sampled hues for decoration. Darken lettering for the light patterned paper. */
export function invitationPalette(style: ConfirmedInvitationTheme["inspiration"]) {
  if (!style || ![style.primary, style.secondary].every(color => /^#[0-9a-f]{6}$/i.test(color))) return undefined;
  const { primary, secondary } = style;
  let ink = primary;
  while (contrastRatio(ink, "#cccccc") < 4.5) ink = mix(ink, 0, 0.15);
  return { primary, secondary, ink, paper: mix(primary, 255, 0.92), wash: mix(secondary, 255, 0.92) };
}
