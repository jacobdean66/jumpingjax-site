import { videoFiles } from "../cinematic";
import { encode, mixAudio } from "./encode";
export type RenderData = {
  duration: number;
  videos: Blob[];
  seconds: number[];
  title: string;
  endText: string;
  samples?: Float32Array;
};

export async function exportScenes(
  canvas: HTMLCanvasElement,
  duration: number,
  signal: AbortSignal,
  progress: (value: number) => void,
  cut: {
    videos: HTMLVideoElement[];
    seconds: number[];
    title: string;
    endText: string;
    music: File | null;
  },
  onFallback?: () => void,
) {
  const videos = cut.videos.map((video) => videoFiles.get(video));
  const samples = cut.music ? await mixAudio(cut.music, duration) : undefined;
  signal.throwIfAborted();
  if (
    typeof Worker !== "undefined" &&
    typeof OffscreenCanvas !== "undefined" &&
    videos.every((b): b is Blob => !!b)
  ) {
    let worker: Worker | undefined;
    let watchdog: ReturnType<typeof setTimeout> | undefined;
    let rearm: (() => void) | undefined;
    let stop: (() => void) | undefined;
    try {
      const target = new Worker(
        new URL("./export.worker.ts", import.meta.url),
        { type: "module" },
      );
      worker = target;
      const data: RenderData = {
        duration,
        videos,
        seconds: cut.seconds,
        title: cut.title,
        endText: cut.endText,
        samples,
      };
      return await new Promise<Blob>((resolve, reject) => {
        // Mobile browsers suspend background workers. Only count stalls
        // while the editor is visible, resetting on every progress message.
        rearm = () => {
          clearTimeout(watchdog);
          if (!document.hidden)
            watchdog = setTimeout(
              () => reject(Error("No progress from video worker.")),
              60000,
            );
        };
        document.addEventListener("visibilitychange", rearm);
        rearm();
        stop = () => reject(signal.reason);
        signal.addEventListener("abort", stop, { once: true });
        target.onerror = (e) => {
          e.preventDefault();
          reject(Error("Background export unavailable."));
        };
        target.onmessage = ({ data }) => {
          if (data.error) reject(Error(data.error));
          else if (data.blob) resolve(data.blob);
          else {
            rearm?.();
            progress(data.progress);
          }
        };
        target.postMessage(data);
      });
    } catch {
      signal.throwIfAborted();
      onFallback?.();
    } finally {
      clearTimeout(watchdog);
      if (rearm) document.removeEventListener("visibilitychange", rearm);
      if (stop) signal.removeEventListener("abort", stop);
      worker?.terminate();
    }
  }
  return encode(canvas, [], duration, signal, progress, {
    ...cut,
    music: null,
    samples,
  });
}
