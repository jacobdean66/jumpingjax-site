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
        const stop = () => reject(signal.reason);
        signal.addEventListener("abort", stop, { once: true });
        target.onerror = (e) => {
          e.preventDefault();
          reject(Error("Background export unavailable."));
        };
        target.onmessage = ({ data }) => {
          if (data.error) reject(Error(data.error));
          else if (data.blob) resolve(data.blob);
          else progress(data.progress);
        };
        target.postMessage(data);
      });
    } catch {
      signal.throwIfAborted();
      progress(0);
    } finally {
      worker?.terminate();
    }
  }
  return encode(canvas, [], duration, signal, progress, {
    ...cut,
    music: null,
    samples,
  });
}
