import { encode } from "./encode";
import type { RenderData } from "./export-scenes";
self.onmessage = async ({ data }: MessageEvent<RenderData>) => {
  try {
    const blob = await encode(
      new OffscreenCanvas(720, 1280),
      [],
      data.duration,
      new AbortController().signal,
      (progress) => self.postMessage({ progress }),
      { ...data, music: null },
    );
    self.postMessage({ blob });
  } catch {
    self.postMessage({ error: "Worker encoding unavailable" });
  }
};
