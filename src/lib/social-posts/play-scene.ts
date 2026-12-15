export const scenePrefix = "Play scene · ";
export const facilityPhoto = "/marketing/jumping-jax-facility-empty-v2.png";

export type SceneSource = {
  title: string;
  category: string;
  url: string;
  link: string;
};

const activities: Record<string, string> = {
  facility: "On the visible inflatable play floor one child makes a small bounce and lands, while a second waits on the mats. Keep the room, existing play equipment and sightlines unchanged.",
  "bounce-houses": "Two spaced children make small alternating bounces on the jumping floor behind the mesh. Show gentle floor compression and balanced landings.",
  combos: "One child bounces gently in the enclosed jumping area. The next waits outside the entrance.",
  "water-slides": "A single rider starts seated near the bottom of the chute and slides feet first into the splash area. Water ripples naturally. Another child watches from the side.",
  slides: "One seated child slides feet first down the lower chute to a clear landing. A second child waits off the slide.",
  "obstacle-courses": "One child steps around the visible soft obstacles at the entrance. The next waits for a clear path.",
  "inflatable-games": "One child takes a turn with the pictured game using its visible play features. A friend cheers from the side. No invented equipment.",
};

const motifs: Record<string, string> = {
  "birthday party": "rainbow pennants and a cake table beyond the play zone",
  "winter wonderland": "silver snowflakes and cool blue lights, warm skin tones",
  "school field day": "team pennants and a distant finish line",
  "neighborhood cookout": "gingham picnic tables and sunlit trees",
  "neon arcade": "pixel shapes and cyan and magenta streamers",
  "tropical luau": "palm leaves and coral hibiscus garlands",
  "space adventure": "paper planets, foil moons and indigo streamers",
};

export function buildPlayScene(source: SceneSource, theme: string, promotion: string, corrections = "") {
  const action = activities[source.category];
  if (!action) throw new Error("Choose a play inflatable or the facility.");
  const indoor = source.category === "facility";
  const setting = indoor ? "Use the pictured indoor venue." : "Set the pictured inflatable on a level grassy lawn in daylight. Remove any studio backdrop.";
  const decor = motifs[theme.trim().toLowerCase()] ?? "Choose a matching color palette and two recognizable decorations";
  const direction = [
    "Create a realistic vertical commercial photograph using the selected photo of " + source.title + ".",
    setting, "Preserve the exact structure, colors, openings, scale and branding.",
    "Use the start of this action as the pose.", action,
    "Use fictional fully clothed children in age-appropriate play clothes, wide view from behind, no recognizable faces. An adult supervises nearby.",
    "Theme for background decorations only: " + theme.trim() + ". " + decor + ". Use original motifs and coordinated bunting outside the play area. No added text, mascots or logos.",
    "Keep natural body proportions, contact shadows and realistic occlusion. Keep exits clear.",
  ].join(" ");
  const motion = [
    "Animate this approved " + theme.trim() + " scene in a single five-second vertical shot.",
    corrections ? "Maintain the exact number and appearance of the people in the approved frame. Animate their safe play according to these already-applied scene notes, without adding anyone during the shot: " + corrections : action,
    "Hold the camera steady. End on the reaction.",
    "Keep the same fully clothed children, supervising adult, decorations and exact equipment throughout. Natural gravity and contact, no flips, collisions, face close-ups, new people, text or cuts.",
  ].join(" ");
  return {
    title: (theme.trim() + " · " + source.title).slice(0, 160),
    goal: scenePrefix + theme.trim(),
    campaign_id: indoor ? "birthday-parties" : "backyard-fun",
    business_focus: indoor ? "facility-parties" : "rentals",
    caption: [promotion.trim() || (indoor ? "Bring the birthday crew indoors for bouncing and cake at Jumping Jax in Greenwood, SC!" : "Bring the " + source.title + " to your next backyard party in Greenwood, SC!"),
      "Check your date with Jumping Jax → " + source.link, "AI-generated illustration of play."].join("\n\n"),
    prompt: direction, source_image_url: source.url, media_type: "video",
    motion_preset: "kids-playing", camera_preset: "static", platforms: ["facebook", "instagram"],
    post_placement: "reel", motion,
  };
}
