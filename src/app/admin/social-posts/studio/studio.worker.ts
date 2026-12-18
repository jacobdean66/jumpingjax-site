import { render, type Movie } from "./mux";
self.onmessage = async ({ data }: MessageEvent<Movie>) => {
  try {
    const blob = await render(
      data,
      (progress) => self.postMessage({ progress }),
      new AbortController().signal,
    );
    self.postMessage({ blob });
  } catch {
    self.postMessage({ error: true });
  }
};
