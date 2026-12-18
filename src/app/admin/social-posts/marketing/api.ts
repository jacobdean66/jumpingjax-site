import type { Desk } from "@/lib/social-posts/marketing";
const endpoint = "/api/social-posts/marketing";
export async function api(body?: object) {
  const r = await fetch(endpoint, {
    cache: "no-store",
    ...(body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {}),
  });
  const data = await r
    .json()
    .catch(() => ({ error: "Request interrupted. Check your library." }));
  if (!r.ok || data.error)
    throw Error(
      data.diagnostics?.message ||
        data.error ||
        "Marketing Studio unavailable.",
    );
  return data;
}
export function readDesk(): Promise<Desk> {
  return api();
}
export async function saveFile(file: Blob, title: string, prompt = "") {
  const type = file.type.split(";")[0];
  if (
    ![
      "image/jpeg",
      "image/png",
      "image/webp",
      "video/mp4",
      "audio/mpeg",
      "audio/mp4",
      "audio/wav",
      "audio/webm",
      "audio/x-wav",
      "audio/ogg",
    ].includes(type)
  )
    throw Error(
      "Choose JPEG, PNG, WebP, MP4, MP3, M4A, WAV, WebM audio or OGG.",
    );
  if (file.size > 52428800) throw Error("Choose a file up to 50 MB.");
  const info = { title: title.slice(0, 160), type };
  const upload = await api({ op: "upload", ...info, size: file.size });
  const result = await fetch(upload.url, {
    method: "PUT",
    headers: { "content-type": type, "x-upsert": "false" },
    body: file,
    credentials: "omit",
  });
  if (!result.ok)
    throw Error(
      "Private upload did not finish. Check the file format and size.",
    );
  return (
    await api({
      op: "register",
      ...info,
      id: upload.id,
      prompt: prompt.slice(0, 1600),
    })
  ).id as string;
}
