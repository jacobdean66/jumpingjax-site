import { createServiceRoleClient } from "@/lib/supabase/admin";
import { bucket } from "./marketing-library";
import { type Engine } from "./marketing";
import { validatedRemoteMediaUrl } from "./social-media-storage";

export const models: Record<Engine, string> = {
  "Wan Fast": "wan-video/wan-2.2-i2v-fast",
  "Seedance 720p": "bytedance/seedance-1-pro",
  "Kling Master": "kwaivgi/kling-v2.1-master",
  "Nano Banana": "google/nano-banana",
};
export function modelInput(
  engine: Engine,
  prompt: string,
  urls: string[],
  duration: number,
) {
  const image = urls[0];
  switch (engine) {
    case "Nano Banana":
      return {
        image_input: urls,
        prompt,
        aspect_ratio: "9:16",
        output_format: "jpg",
      };
    case "Wan Fast":
      return {
        prompt,
        image,
        num_frames: 81,
        frames_per_second: 16,
        resolution: "480p",
      };
    case "Seedance 720p":
      return {
        image,
        prompt,
        duration,
        resolution: "720p",
        camera_fixed: false,
      };
    case "Kling Master":
      return { start_image: image, prompt, duration };
  }
}
const request = async (path: string, body?: object) => {
  const token = process.env.REPLICATE_API_TOKEN;
  if (!token) throw Error("Not configured");
  return fetch("https://api.replicate.com/v1/" + path, {
    method: body ? "POST" : "GET",
    headers: {
      authorization: "Bearer " + token,
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(24000),
    redirect: "error",
    cache: "no-store",
  });
};
export async function beginJob(
  job: {
    id: string;
    engine: Engine;
    owner_id: string;
    prompt: string;
    duration: number;
    title: string;
    source_id: string;
    estimate: number;
    campaign: string;
  },
  urls: string[],
) {
  const db = createServiceRoleClient();
  // The unique request ID must commit before money can be spent. Replays only look up the receipt.
  const { error } = await db
    .from("marketing_jobs")
    .insert({ ...job, state: "submitting" });
  if (error) {
    if (error.code === "23505")
      return {
        existing: true,
        detail:
          "Already requested. Check the existing render before trying again.",
      };
    throw Error("Could not save request");
  }
  let state = "uncertain",
    detail: string | null =
      "No receipt. Check provider activity before another purchase.",
    prediction: string | null = null;
  try {
    const res = await request("models/" + models[job.engine] + "/predictions", {
      input: modelInput(job.engine, job.prompt, urls, job.duration),
    });
    if (res.ok) {
      const result = await res.json();
      if (result.id) {
        prediction = result.id;
        state = "processing";
        detail = null;
      }
    } else if (res.status >= 400 && res.status < 500 && res.status !== 408) {
      state = "failed";
      detail = "Provider declined this request. Review the input and account.";
    }
  } catch {
    /* No automatic retries of a billable request. */
  }
  const updated = await db
    .from("marketing_jobs")
    .update({ state, prediction, detail, updated_at: new Date().toISOString() })
    .eq("id", job.id);
  if (updated.error) throw Error("Could not store receipt");
  return { state, detail };
}
export async function checkJob(id: string, owner: string) {
  const db = createServiceRoleClient();
  const { data: job, error } = await db
    .from("marketing_jobs")
    .select("*")
    .eq("owner_id", owner)
    .eq("id", id)
    .single();
  if (error || !job) throw Error("No saved job");
  if (!job.prediction || !["processing", "saving"].includes(job.state))
    return { state: job.state };
  const update = async (state: string, detail: string | null = null) => {
    const r = await db
      .from("marketing_jobs")
      .update({ state, detail, updated_at: new Date().toISOString() })
      .eq("id", id);
    if (r.error) throw Error("Could not save progress");
    return { state, detail };
  };
  const existing = await db
    .from("marketing_library")
    .select("id")
    .eq("id", "render:" + id)
    .maybeSingle();
  if (existing.data) return update("ready");
  const r = await request("predictions/" + encodeURIComponent(job.prediction));
  if (r.status === 404 && Date.now() - Date.parse(job.created_at) > 3600000)
    return update("failed", "Provider result expired. Check your saved files.");
  if (!r.ok) throw Error("Status unavailable");
  const result = await r.json();
  if (result.model !== models[job.engine as Engine])
    throw Error("Unexpected model");
  if (["canceled", "failed"].includes(result.status))
    return update(
      "failed",
      "The provider ended this job without a usable result.",
    );
  if (result.status !== "succeeded") return update("processing");
  // Journey editors retain the original local-only media policy. The owner chooses when to save a copy.
  if (job.source_id.startsWith("journey:")) return update("ready");
  const output = Array.isArray(result.output)
    ? result.output[0]
    : result.output;
  if (typeof output !== "string")
    return update("failed", "Provider returned no media.");
  const url = validatedRemoteMediaUrl(output);
  if (
    url.hostname !== "replicate.delivery" &&
    !url.hostname.endsWith(".replicate.delivery")
  )
    throw Error("Invalid output host");
  const video = job.engine !== "Nano Banana",
    kind = video ? "video" : "image";
  const path = "renders/" + id + (video ? ".mp4" : ".jpg");
  const response = await fetch(url, {
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(22000),
  });
  if ([404, 410].includes(response.status))
    return update(
      "failed",
      "Provider file expired. Check your downloads before paying again.",
    );
  if (!response.ok) throw Error("Download unavailable");
  const bytes = Buffer.from(await response.arrayBuffer());
  if (!bytes.length || bytes.length > 52428800)
    throw Error("Invalid output size");
  const uploaded = await db.storage
    .from(bucket)
    .upload(path, bytes, {
      contentType: video ? "video/mp4" : "image/jpeg",
      upsert: true,
    });
  if (uploaded.error) throw Error("Private save failed");
  const saved = await db
    .from("marketing_library")
    .upsert(
      {
        id: "render:" + id,
        title: job.title,
        kind,
        storage_path: path,
        prompt: job.prompt,
        origin: "Quick Ad",
        campaign: job.campaign,
        metadata: {
          engine: job.engine,
          duration: job.duration,
          source: job.source_id,
        },
      },
      { onConflict: "id", ignoreDuplicates: true },
    );
  if (saved.error) throw Error("Media index unavailable");
  return update("ready");
}
