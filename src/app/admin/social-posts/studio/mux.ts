import {
  AudioSample,
  AudioSampleSource,
  canEncodeAudio,
  canEncodeVideo,
  Output,
  Mp4OutputFormat,
  BufferTarget,
  CanvasSource,
  Input,
  BlobSource,
  MP4,
  CanvasSink,
} from "mediabunny";
import { surface, ctx, draw, plate, W, H } from "./art";
import type { Shot } from "./project";
export type Movie = {
  shots: Shot[];
  photo: Blob;
  backdrop: string;
  bg?: Blob;
  audio?: Float32Array;
  highQuality?: boolean;
};
export async function render(
  data: Movie,
  progress: (n: number) => void,
  signal: AbortSignal,
) {
  const { shots, photo, bg, backdrop, audio } = data;
  const fps = 24,
    total = shots.reduce((n, s) => n + s.seconds * fps, 0);
  const bitrate = data.highQuality
    ? 4200000
    : Math.floor(Math.min(3400000, (23300000 * fps) / total));
  const canvas = surface(),
    c = ctx(canvas),
    target = new BufferTarget();
  const output = new Output({
    format: new Mp4OutputFormat({ fastStart: "in-memory" }),
    target,
  });
  const config = { width: W, height: H, bitrate };
  const codec = (await canEncodeVideo("avc", config)) ? "avc" : "vp9";
  if (!(await canEncodeVideo(codec, config)))
    throw Error("Video export needs WebCodecs. Use current Safari or Chrome.");
  const video = new CanvasSource(canvas, { codec, bitrate });
  output.addVideoTrack(video, { frameRate: fps });
  let soundtrack: AudioSampleSource | undefined;
  if (audio) {
    const codec = (await canEncodeAudio("aac", {
      sampleRate: 48000,
      numberOfChannels: 2,
    }))
      ? "aac"
      : "opus";
    soundtrack = new AudioSampleSource({ codec, bitrate: 96000 });
    output.addAudioTrack(soundtrack);
  }
  await output.start();
  let frame = 0,
    last = performance.now();
  try {
    for (const s of shots) {
      signal.throwIfAborted();
      const prepared = await plate(
        s.still ?? s.source ?? photo,
        s,
        s.still ? "Original" : backdrop,
        bg,
      );
      const count = s.seconds * fps;
      let index = 0;
      async function append(img?: CanvasImageSource) {
        signal.throwIfAborted();
        draw(c, prepared, s, index++ / (count - 1), img);
        await video.add(frame / fps, 1 / fps);
        if (++frame % 12 === 0) progress(Math.round((frame / total) * 100));
        if (typeof document !== "undefined" && performance.now() - last > 14) {
          await new Promise((r) => setTimeout(r, 0));
          last = performance.now();
        }
      }
      if (s.clip) {
        const input = new Input({
          source: new BlobSource(s.clip),
          formats: [MP4],
        });
        try {
          const track = await input.getPrimaryVideoTrack();
          if (!track) throw Error("Missing video track.");
          const start = await track.getFirstTimestamp(),
            length = (await track.computeDuration()) - start;
          const sink = new CanvasSink(track, { poolSize: 2 });
          for await (const sample of sink.canvasesAtTimestamps(
            Array.from(
              { length: count },
              (_, i) => start + (length * i) / count,
            ),
          )) {
            if (!sample) throw Error("Missing video frame.");
            await append(sample.canvas);
          }
        } finally {
          input.dispose();
        }
      } else for (let i = 0; i < count; i++) await append();
    }
    if (frame !== total) throw Error("Incomplete video.");
    if (soundtrack && audio) {
      const sample = new AudioSample({
        data: audio,
        format: "f32-planar",
        numberOfChannels: 2,
        sampleRate: 48000,
        timestamp: 0,
      });
      try {
        await soundtrack.add(sample);
      } finally {
        sample.close();
      }
    }
    await output.finalize();
    return new Blob([target.buffer!], { type: "video/mp4" });
  } catch (e) {
    await output.cancel().catch(() => {});
    throw e;
  }
}
