import { createServiceRoleClient } from "@/lib/supabase/admin";
import { getCanonicalSiteUrl } from "@/lib/site-url";
import { loadWebsiteRentals } from "@/lib/rentals/public-catalog";
import { listSocialPosts } from "./social-post-data";
import { facilityPhoto } from "./play-scene";
import { music } from "./creative";
import { type Desk, type Item, type Job, type Feedback } from "./marketing";
export const bucket = "marketing-studio";
export function publicSource(value: string) {
  if (value.startsWith("/") && !value.startsWith("//"))
    return new URL(value, getCanonicalSiteUrl()).href;
  try {
    const u = new URL(value);
    if (u.protocol === "https:" && !u.username && !u.password) return u.href;
  } catch {}
  return "";
}
export async function savedItems() {
  const db = createServiceRoleClient();
  const items: Item[] = [];
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await db
      .from("marketing_library")
      .select("*")
      .order("created_at", { ascending: false })
      .order("id")
      .range(offset, offset + 499);
    if (error) throw Error("Library storage unavailable.");
    items.push(...data);
    if (data.length < 500) break;
  }
  const paths = items.flatMap((x) => (x.storage_path ? [x.storage_path] : []));
  const urls = new Map<string, string>();
  for (let i = 0; i < paths.length; i += 100) {
    const { data, error } = await db.storage
      .from(bucket)
      .createSignedUrls(paths.slice(i, i + 100), 3600);
    if (error) throw Error("Private files unavailable.");
    for (const r of data)
      if (r.path && r.signedUrl) urls.set(r.path, r.signedUrl);
  }
  return items.map((x) => ({
    ...x,
    url: x.storage_path
      ? urls.get(x.storage_path) || null
      : x.url
        ? publicSource(x.url)
        : null,
  }));
}
export async function marketingDesk(owner: string): Promise<Desk> {
  const db = createServiceRoleClient(),
    warnings: string[] = [],
    items: Item[] = [],
    jobs: Job[] = [];
  const [posts, library, inventory, assets, ratings, queue, modal] =
    await Promise.all([
      listSocialPosts().catch(() => {
        warnings.push("Drafts unavailable");
        return [];
      }),
      savedItems().catch(() => {
        warnings.push("Private library unavailable");
        return [];
      }),
      loadWebsiteRentals().catch(() => {
        warnings.push("Catalog unavailable");
        return [];
      }),
      db
        .from("social_post_assets")
        .select(
          "id,social_post_id,asset_type,asset_stage,url,generation_prompt,generation_status,created_at,generation_cost,provider,model,rating,is_favorite,prediction_id",
        )
        .order("created_at", { ascending: false }),
      db.from("marketing_feedback").select("*"),
      db
        .from("marketing_jobs")
        .select(
          "id,title,state,engine,duration,estimate,created_at,detail,source_id,prompt,campaign",
        )
        .eq("owner_id", owner)
        .order("created_at", { ascending: false }),
      db
        .from("modal_video_jobs")
        .select("id,post_id,state,created_at,engine,reserve")
        .order("created_at", { ascending: false })
        .limit(80),
    ]);
  for (const [name, r] of Object.entries({ assets, ratings, queue, modal }))
    if (r.error) warnings.push(name + " unavailable");
  const feedback: Record<string, Feedback> = Object.fromEntries(
    (ratings.data || []).map((r) => [r.id, r]),
  );
  const summary = posts.map((p) => ({
    id: p.id,
    title: p.title || "Untitled post",
    campaign_id: p.campaign_id,
    status: p.status,
    scheduled_for: p.scheduled_for,
    posted_at: p.posted_at,
    media_type: p.media_type,
    caption: p.caption,
  }));
  items.push(...library);
  for (const p of posts) {
    const base = {
      title: p.title || "Social draft",
      origin: "Social Posts",
      post: p.id,
      prompt: p.prompt,
      campaign: p.campaign_id,
      created_at: p.created_at,
    };
    const seen = new Set<string>();
    for (const [key, url] of Object.entries({
      media: p.media_url,
      approved: p.approved_image_url,
      generated: p.generated_image_url,
      original: p.original_image_url,
      source: p.source_image_url,
    })) {
      if (!url || seen.has(url) || !publicSource(url)) continue;
      seen.add(url);
      items.push({
        ...base,
        id: key === "media" ? "post:" + p.id : key + ":" + p.id,
        kind: key === "media" && p.media_type === "video" ? "video" : "image",
        url: publicSource(url),
      });
    }
    if (!p.media_url)
      items.push({
        ...base,
        id: "post:" + p.id,
        kind: "concept",
        prompt: p.prompt || p.caption,
      });
  }
  for (const a of assets.data ?? []) {
    const p = posts.find((x) => x.id === a.social_post_id),
      title = p?.title || "Saved asset";
    if (
      a.url &&
      publicSource(a.url) &&
      !items.some((x) => x.post === p?.id && x.url === publicSource(a.url))
    ) {
      items.push({
        id: "asset:" + a.id,
        origin: a.asset_stage,
        title,
        post: p?.id,
        campaign: p?.campaign_id,
        kind: a.asset_type,
        url: publicSource(a.url),
        prompt: a.generation_prompt,
        created_at: a.created_at,
      });
    }
    if (a.generation_status)
      jobs.push({
        id: "asset:" + a.id,
        title,
        engine: a.provider || a.asset_type,
        state: a.generation_status,
        estimate: a.generation_cost,
        duration: 0,
        created_at: a.created_at,
        link: "/admin/social-posts/" + a.social_post_id,
      });
  }
  for (const row of modal.data ?? [])
    jobs.push({
      id: "modal:" + row.id,
      title: posts.find((p) => p.id === row.post_id)?.title || "Modal video",
      engine: row.engine,
      state: row.state,
      duration: 0,
      estimate: null,
      created_at: row.created_at,
      link: "/admin/social-posts/" + row.post_id + "?engine=modal",
    });
  for (const job of queue.data ?? []) {
    const link = (
      {
        "journey:event": "/admin/social-posts/studio?event=1",
        "journey:studio": "/admin/social-posts/studio",
        "journey:journey": "/admin/social-posts/photo-journey",
      } as Record<string, string>
    )[job.source_id];
    jobs.push({ ...job, link });
  }
  jobs.sort((a, b) => b.created_at.localeCompare(a.created_at));
  items.push({
    id: "room",
    kind: "image",
    title: "Indoor party room",
    url: publicSource(facilityPhoto),
    origin: "Catalog",
  });
  for (const p of inventory)
    if (p.imageSrc)
      items.push({
        id: "rental:" + p.slug,
        kind: "image",
        title: p.title,
        url: publicSource(p.imageSrc),
        origin: "Catalog",
        metadata: { category: p.categoryId },
      });
  for (const genre of music)
    items.push({
      id: "music:" + genre,
      title: genre,
      url: publicSource("/journey-music/" + genre + ".mp3"),
      kind: "audio",
      origin: "House music",
    });
  return {
    items,
    jobs,
    posts: summary,
    feedback,
    warnings,
    archive: library.some((x) => x.origin === "AI Ads"),
  };
}
