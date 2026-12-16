import { playSources } from "../social-posts/play-sources";
import { buildPlayScene } from "../social-posts/play-scene";
import { createServiceRoleClient } from "../supabase/admin";
import { get } from "./store";

// Move a pristine draft to the existing owner studio. Never replace edits or start a render.
export async function prepareStudio(id: string, url: string) {
  const source = playSources().find((x) => x.url === url);
  const { payload } = await get("result", id);
  if (!source || !payload.postId || !payload.draft)
    throw Error("Entry unavailable.");
  const draft = payload.draft;
  const {
    goal,
    prompt,
    campaign_id,
    business_focus,
    motion_preset,
    camera_preset,
  } = buildPlayScene(source, draft.topic, draft.caption);
  const { data, error } = await createServiceRoleClient()
    .from("social_posts")
    .update({
      goal,
      prompt,
      campaign_id,
      business_focus,
      motion_preset,
      camera_preset,
      source_image_url: source.url,
    })
    .eq("id", payload.postId)
    .eq("status", "draft")
    .eq("media_type", "video")
    .eq("goal", "Booking inquiries")
    .eq("prompt", draft.script)
    .eq("caption", draft.caption)
    .is("source_image_url", null)
    .is("media_url", null)
    .is("generated_image_url", null)
    .select("id")
    .single();
  if (!data || error)
    throw Error(
      "Entry already prepared or changed. Open the saved draft to continue.",
    );
}
