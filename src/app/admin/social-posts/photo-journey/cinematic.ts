import { pollJob } from "./poll";
export { pollJob };
import { flushSync } from "react-dom";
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
  onJob?: (job: string) => void,
  checkpoint?: Checkpoint,
) {
  const form = new FormData();
  form.append("start", await jpeg(first), "start.jpg");
  form.append("end", await jpeg(last), "end.jpg");
  form.append("requestId", "journey-" + crypto.randomUUID());
  form.append("consent", "approve-paid-pair");
  if (storyMotion) form.append("storyMotion", "yes");
  const blob = await predict(form, false, onStatus, signal, onJob, checkpoint);
  return loadClip(blob);
}
type Checkpoint = (requestId: string | null) => Promise<void>;
export async function animateScene(
  first: Shot,
  story: Story,
  step: number,
  onStatus: (message: string) => void,
  signal: AbortSignal,
  onJob?: (job: string) => void,
  checkpoint?: Checkpoint,
) {
  const form = new FormData();
  form.append("start", await jpeg(first), "opening.jpg");
  form.append("story", JSON.stringify(story));
  form.append("step", String(step));
  form.append("consent", "approve-paid-action");
  form.append("requestId", "journey-" + crypto.randomUUID());
  return loadClip(
    await predict(form, false, onStatus, signal, onJob, checkpoint),
  );
}
export const videoFiles = new WeakMap<HTMLVideoElement, Blob>();
export async function loadClip(blob: Blob) {
  // A detached player may never decode a first frame on mobile. The bytes
  // are the take. Previews and export can decode them independently.
  if (!blob.size)
    throw Error(
      "The video file is empty. Recover this take before rendering again.",
    );
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "none";
  videoFiles.set(video, blob);
  video.src = URL.createObjectURL(blob);
  return video;
}
export async function generateScene(
  refs: Shot[],
  story: Story,
  step: number,
  onStatus: (message: string) => void,
  signal: AbortSignal,
  onJob?: (job: string) => void,
  checkpoint?: Checkpoint,
) {
  const form = new FormData();
  for (const ref of refs)
    form.append("reference", await jpeg(ref), "portrait.jpg");
  form.append("requestId", "journey-" + crypto.randomUUID());
  form.append("consent", "approve-paid-story");
  form.append("story", JSON.stringify(story));
  form.append("step", String(step));
  const image = await predict(form, true, onStatus, signal, onJob, checkpoint);
  return new File([image], "scene.jpg", { type: "image/jpeg" });
}
async function predict(
  form: FormData,
  still: boolean,
  onStatus: (message: string) => void,
  signal: AbortSignal,
  onJob?: (job: string) => void,
  checkpoint?: Checkpoint,
) {
  const url = "/api/social-posts/photo-journey/transition";
  const headers = {
    "x-journey-scene": still
      ? "still"
      : form.has("story") || form.has("studio")
        ? "action"
        : "motion",
  };
  const reference = String(form.get("requestId"));
  signal.throwIfAborted();
  if (checkpoint) {
    await checkpoint(reference);
    if (signal.aborted) await checkpoint(null);
  }
  signal.throwIfAborted();
  let started: Response;
  let result;
  const controller = new AbortController();
  const cancel = () => controller.abort();
  const timer = setTimeout(cancel, 65000);
  signal.addEventListener("abort", cancel, { once: true });
  try {
    started = await fetch(url, {
      method: "POST",
      headers,
      body: form,
      signal: controller.signal,
    });
    result = await started.json();
  } catch (error) {
    signal.throwIfAborted();
    if (!checkpoint) throw error;
    return pollJob(reference, headers["x-journey-scene"], onStatus, signal);
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", cancel);
  }
  if (!started.ok || !result?.job) {
    if (
      checkpoint &&
      (started.status >= 500 || started.status === 408 || started.ok)
    )
      return pollJob(reference, headers["x-journey-scene"], onStatus, signal);
    await checkpoint?.(null);
    throw Error(result?.error || "Could not start this transition.");
  }
  // Commit the job reference before yielding to background timers.
  flushSync(() => {
    onJob?.(result.job);
    onStatus("Submitted · rendering in background");
  });
  return pollJob(result.job, headers["x-journey-scene"], onStatus, signal);
}

export function generateStudioTake(image:Blob,brief:import("@/lib/social-posts/creative").Brief,still:boolean,onStatus:(message:string)=>void,signal:AbortSignal,checkpoint:Checkpoint,references:Blob[]=[]){
 const form=new FormData();
 form.append("start",image,"shot.jpg");
 form.append("requestId","journey-"+crypto.randomUUID());
 form.append("consent",still?"approve-paid-story":"approve-paid-action");
 form.append("studio",JSON.stringify(brief));
 for(const ref of references)form.append("reference",ref,"reference.jpg");
 return predict(form,still,onStatus,signal,undefined,checkpoint);
}
