import type { Story } from "@/lib/social-posts/auto-journey";
import type { Shot } from "./engine";

function jpeg(photo: Shot) {
  return new Promise<Blob>((resolve, reject) =>
    photo.image.toBlob(
      (blob) =>
        blob ? resolve(blob) : reject(Error("Could not export the photo.")),
      "image/jpeg",
      0.86,
    ),
  );
}
export async function generatePair(
  first: Shot,
  last: Shot,
  onStatus: (message: string) => void,
  signal: AbortSignal,
  storyMotion = false,
) {
  const form = new FormData();
  form.append("start", await jpeg(first), "start.jpg");
  form.append("end", await jpeg(last), "end.jpg");
  form.append("requestId", "journey-" + crypto.randomUUID());
  form.append("consent", "approve-paid-pair");
  if (storyMotion) form.append("storyMotion", "yes");
  const blob = await predict(form, false, onStatus, signal);
  return loadClip(blob);
}
export async function animateScene(
  first: Shot,
  story: Story,
  step: number,
  onStatus: (message: string) => void,
  signal: AbortSignal,
) {
  const form = new FormData();
  form.append("start", await jpeg(first), "opening.jpg");
  form.append("story", JSON.stringify(story));
  form.append("step", String(step));
  form.append("consent", "approve-paid-action");
  form.append("requestId", "journey-" + crypto.randomUUID());
  return loadClip(await predict(form, false, onStatus, signal));
}
async function loadClip(blob: Blob) {
  const src = URL.createObjectURL(blob);
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(Error("Video loading timed out.")),
        20000,
      );
      video.onloadeddata = () => {
        clearTimeout(timer);
        resolve();
      };
      video.onerror = () => {
        clearTimeout(timer);
        reject(Error("Cannot play this transition on this device."));
      };
      video.src = src;
    });
    if (!Number.isFinite(video.duration) || video.duration < 1)
      throw Error("Invalid transition length.");
    return video;
  } catch (error) {
    URL.revokeObjectURL(src);
    throw error;
  }
}
export async function generateScene(
  refs: Shot[],
  story: Story,
  step: number,
  onStatus: (message: string) => void,
  signal: AbortSignal,
) {
  const form = new FormData();
  for (const ref of refs)
    form.append("reference", await jpeg(ref), "portrait.jpg");
  form.append("requestId", "journey-" + crypto.randomUUID());
  form.append("consent", "approve-paid-story");
  form.append("story", JSON.stringify(story));
  form.append("step", String(step));
  const image = await predict(form, true, onStatus, signal);
  return new File([image], "scene.jpg", { type: "image/jpeg" });
}
async function predict(
  form: FormData,
  still: boolean,
  onStatus: (message: string) => void,
  signal: AbortSignal,
) {
  const url = "/api/social-posts/photo-journey/transition";
  const headers = {
    "x-journey-scene": still
      ? "still"
      : form.has("story")
        ? "action"
        : "motion",
  };
  const started = await fetch(url, {
    method: "POST",
    headers,
    body: form,
    signal,
  });
  const result = await started.json();
  if (!started.ok || !result.job)
    throw Error(result.error || "Could not start this transition.");
  for (let i = 0; i < 120; i++) {
    await new Promise((resolve) => setTimeout(resolve, 4000));
    signal.throwIfAborted();
    onStatus("Rendering · " + (i + 1) * 4 + "s elapsed");
    const response = await fetch(url, {
      method: "POST",
      headers: { ...headers, "x-journey-job": result.job },
      signal,
    });
    if (!response.ok)
      throw Error(
        (await response.json()).error || "Could not retrieve the transition.",
      );
    if (
      response.headers
        .get("content-type")
        ?.startsWith(still ? "image/jpeg" : "video/mp4")
    )
      return response.blob();
  }
  throw Error(
    "Render still pending. Check Replicate before starting another paid render.",
  );
}
