import {
  BlobSource,
  BufferTarget,
  CanvasSink,
  CanvasSource,
  Input,
  MP4,
  Mp4OutputFormat,
  Output,
  canEncodeVideo,
} from "mediabunny";
import { painter, type Shot } from "../engine";

export async function videoCodec() {
  for (const codec of ["avc", "vp9"] as const) {
    if (
      await canEncodeVideo(codec, {
        width: 720,
        height: 1280,
        bitrate: 1800000,
      })
    )
      return codec;
  }
  throw Error(
    "MP4 encoding requires a browser with WebCodecs. Try recent Chrome or Safari.",
  );
}

// Use explicit timestamps rather than the speed at which this device can draw.
export async function encode(
  canvas: HTMLCanvasElement,
  shots: Shot[],
  duration: number,
  signal: AbortSignal,
  progress: (value: number) => void,
) {
  const target = new BufferTarget();
  const output = new Output({
    format: new Mp4OutputFormat({ fastStart: "in-memory" }),
    target,
  });
  const source = new CanvasSource(canvas, {
    codec: await videoCodec(),
    bitrate: Math.floor(Math.min(3000000, 24500000 / duration)),
  });
  const fps = 24,
    total = Math.round(fps * duration),
    pairs = shots.length - 1;
  const screen = painter(canvas);
  output.addVideoTrack(source, { frameRate: fps });
  let frame = 0;
  async function append() {
    signal.throwIfAborted();
    await source.add(frame / fps, 1 / fps);
    if (++frame % 12 === 0) progress(Math.round((100 * frame) / total));
  }
  await output.start();
  try {
    for (let i = 0; i < pairs; i++) {
      const count = Math.round((total * (i + 1)) / pairs) - frame;
      const video = shots[i].cinematic?.video;
      if (video) {
        const blob = await (await fetch(video.src, { signal })).blob();
        const input = new Input({
          source: new BlobSource(blob),
          formats: [MP4],
        });
        try {
          const track = await input.getPrimaryVideoTrack();
          if (!track) throw Error("Missing video track.");
          const start = await track.getFirstTimestamp();
          const sink = new CanvasSink(track, { poolSize: 2 });
          const timestamps = Array.from(
            { length: count },
            (_, j) => start + (video.duration * j) / count,
          );
          for await (const sample of sink.canvasesAtTimestamps(timestamps)) {
            if (!sample) throw Error("Unable to decode a generated frame.");
            canvas.getContext("2d")!.drawImage(sample.canvas, 0, 0, 720, 1280);
            await append();
          }
        } finally {
          input.dispose();
        }
      } else {
        for (let j = 0; j < count; j++) {
          screen.draw(shots, i + j / (count - 1), "", false);
          await append();
        }
      }
    }
    if (frame !== total) throw Error("Video length mismatch.");
    await output.finalize();
    return new Blob([target.buffer!], { type: "video/mp4" });
  } catch (e) {
    await output.cancel().catch(() => {});
    throw e;
  } finally {
    screen.stop();
  }
}
