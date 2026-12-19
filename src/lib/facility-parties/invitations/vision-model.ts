/** Both visual search and invitation advice use the same protected vision model. */
export function invitationVisionModel() {
  return process.env.INVITATION_THEME_VISION_MODEL?.trim() || "gpt-5.4-mini";
}
