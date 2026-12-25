import { createServiceRoleClient } from "@/lib/supabase/admin";
import { bucket } from "@/lib/social-posts/marketing-library";
import { aiVideoAppUrl, isTrustedVideoWorkerUrl } from "@/lib/social-posts/social-video-utils";

const formats: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "video/mp4": "mp4",
  "video/quicktime": "mov",
};
async function original(value: string) {
  const inline = /^data:(image\/(?:png|jpeg|webp));base64,/i.exec(value);
  if (inline)
    return {
      type: inline[1].toLowerCase(),
      bytes: Buffer.from(value.slice(inline[0].length), "base64"),
    };
  const url = new URL(value);
  if (
    url.protocol !== "https:" ||
    url.port ||
    url.username ||
    url.password ||
    !(
      url.hostname === "pweglvzxrwbbvuddtozh.supabase.co" ||
      url.hostname === "replicate.delivery" ||
      url.hostname.endsWith(".replicate.delivery")
    )
  )
    return null;
  const r = await fetch(url, {
    signal: AbortSignal.timeout(14000),
    redirect: "error",
    cache: "no-store",
  });
  if (!r.ok || !r.body) return null;
  const type = r.headers.get("content-type")?.split(";")[0] || "";
  if (!Object.hasOwn(formats, type)) return null;
  const reader = r.body.getReader(),
    chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const chunk = await reader.read();
    if (chunk.done) break;
    total += chunk.value.byteLength;
    if (total > 52428800) {
      await reader.cancel();
      return null;
    }
    chunks.push(chunk.value);
  }
  return { type, bytes: Buffer.concat(chunks) };
}
// The source is frozen. A page can safely be replayed after a disconnect.
export async function recoverAd(
  source: "references" | "memory",
  offset: number,
) {
  const key = process.env.JJX_MARKETING_BRIDGE;
  if (!key) throw Error();
  const base = aiVideoAppUrl();
  if (!isTrustedVideoWorkerUrl(base)) throw Error();
  const r = await fetch(
    base + "/api/archive?source=" +
      source +
      "&offset=" +
      offset,
    {
      headers: { authorization: "Bearer " + key },
      redirect: "error",
      signal: AbortSignal.timeout(18000),
      cache: "no-store",
    },
  );
  if (!r.ok) throw Error();
  const { row } = await r.json();
  if (row === null)
    return {
      next: source === "memory" ? { source: "references", offset: 0 } : null,
      missing: 0,
    };
  const missing = await storeAd(source, row);
  return { next: { source, offset: offset + 1 }, missing };
}

export async function storeAd(
  source: "browser" | "references" | "memory",
  row: {
    id: string;
    signed_url?: string;
    video_url?: string;
    image_url?: string;
    prompt?: string;
    source_note?: string;
    content?: string;
    name?: string;
    created_at?: string;
    role?: string;
    model?: string;
    duration?: number;
    rating?: string;
    storage_path?: string;
  },
) {
  if (!row?.id || !/^[-\w]+$/.test(String(row.id))) throw Error();
  const db = createServiceRoleClient();
  const files: [string, string | undefined | null][] =
    source === "references"
      ? [["reference", row.signed_url]]
      : ([
          ["video", row.video_url],
          ["image", row.image_url],
        ].filter((pair) => pair[1]) as [string, string][]);
  if (!files.length) files.push(["idea", null]);
  let missing = 0;
  for (const [slot, url] of files) {
    const id = "legacy:" + source + ":" + row.id + ":" + slot;
    const previous = await db
      .from("marketing_library")
      .select("storage_path")
      .eq("id", id)
      .maybeSingle();
    if (previous.error) throw Error();
    if (!previous.data?.storage_path) {
      const file = url ? await original(url).catch(() => null) : null;
      let storage_path = null,
        kind = "concept";
      if (file?.bytes.length && file.bytes.length <= 52428800) {
        kind = file.type.split("/")[0];
        storage_path =
          "archive/" +
          source +
          "/" +
          row.id +
          "-" +
          slot +
          "." +
          formats[file.type];
        const saved = await db.storage
          .from(bucket)
          .upload(storage_path, file.bytes, {
            contentType: file.type,
            upsert: true,
          });
        if (saved.error) throw Error();
      } else if (slot !== "idea") missing++;
      const prompt = row.prompt || row.source_note || row.content || "";
      const title =
        String(row.name || prompt || "AI Ads").slice(0, 120) +
        (kind === "concept" && slot !== "idea"
          ? " (original unavailable)"
          : "");
      const saved = await db.from("marketing_library").upsert({
        id,
        title,
        kind,
        storage_path,
        prompt,
        origin: "AI Ads",
        created_at: row.created_at,
        metadata: {
          role: row.role,
          model: row.model,
          duration: row.duration,
          content: row.content,
          rating: row.rating,
          original_path: row.storage_path,
        },
      });
      if (saved.error) throw Error();
    }
    if (row.rating && slot === files[0][0]) {
      const vote = await db
        .from("marketing_feedback")
        .upsert(
          { id, vote: row.rating === "like" ? 1 : -1 },
          { onConflict: "id", ignoreDuplicates: true },
        );
      if (vote.error) throw Error();
    }
  }
  return missing;
}
