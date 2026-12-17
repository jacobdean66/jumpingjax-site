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
) {
  const url = "/api/social-posts/photo-journey/transition";
  const form = new FormData();
  form.append("start", await jpeg(first), "start.jpg");
  form.append("end", await jpeg(last), "end.jpg");
  form.append("requestId", "journey-" + crypto.randomUUID());
  form.append("consent", "approve-paid-pair");
  const started = await fetch(url, { method: "POST", body: form, signal });
  const result = await started.json();
  if (!started.ok || !result.job)
    throw Error(result.error || "Could not start this transition.");
  for (let i = 0; i < 120; i++) {
    await new Promise((resolve) => setTimeout(resolve, 4000));
    signal.throwIfAborted();
    onStatus("Rendering transition · " + (i + 1) * 4 + "s elapsed");
    const response = await fetch(url, {
      method: "POST",
      headers: { "x-journey-job": result.job },
      signal,
    });
    if (!response.ok)
      throw Error(
        (await response.json()).error || "Could not retrieve the transition.",
      );
    if (response.headers.get("content-type")?.startsWith("video/mp4")) {
      const src = URL.createObjectURL(await response.blob());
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
  }
  throw Error(
    "Render still pending. Check Replicate before starting another paid render.",
  );
}
